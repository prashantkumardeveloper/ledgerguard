from typing import Any, Dict, List, Optional, Set, Tuple
import networkx as nx
from sqlalchemy.orm import Session
from app.models.entities import (
    Account,
    Alert,
    Counterparty,
    Customer,
    Device,
    EntityLink,
    Transaction,
)


def link_transaction_entities(
    db: Session,
    txn: Transaction,
    customer: Customer,
    account: Account,
    counterparty: Optional[Counterparty],
    device: Optional[Device],
    is_suspicious: bool,
) -> List[EntityLink]:
    """
    Create or strengthen real relationship edges between Customer, Account,
    Device, Counterparty, and Transaction in PostgreSQL/SQLite.
    """
    created_or_updated: List[EntityLink] = []

    edges: List[Tuple[str, str, str, str, str, bool]] = [
        ("customer", f"cust:{customer.id}", "account", f"acct:{account.id}", "OWNS_ACCOUNT", False),
        ("account", f"acct:{account.id}", "transaction", f"txn:{txn.id}", "EXECUTED_TXN", is_suspicious),
    ]
    if device is not None:
        edges.append(("customer", f"cust:{customer.id}", "device", f"dev:{device.id}", "USED_DEVICE", is_suspicious))
        edges.append(("account", f"acct:{account.id}", "device", f"dev:{device.id}", "ACCESSED_FROM", is_suspicious))
    if counterparty is not None:
        edges.append(("transaction", f"txn:{txn.id}", "counterparty", f"cp:{counterparty.id}", "SENT_TO", is_suspicious))
        edges.append(("account", f"acct:{account.id}", "counterparty", f"cp:{counterparty.id}", "TRANSFERRED_TO", is_suspicious))
        if device is not None:
            edges.append(("device", f"dev:{device.id}", "counterparty", f"cp:{counterparty.id}", "ROUTED_TO", is_suspicious))

    for src_t, src_id, tgt_t, tgt_id, rel, susp in edges:
        existing = (
            db.query(EntityLink)
            .filter(
                EntityLink.source_id == src_id,
                EntityLink.target_id == tgt_id,
                EntityLink.relationship_type == rel,
            )
            .first()
        )
        if existing:
            existing.weight = float(existing.weight) + 1.0
            if susp:
                existing.is_suspicious = True
            created_or_updated.append(existing)
        else:
            link = EntityLink(
                source_type=src_t,
                source_id=src_id,
                target_type=tgt_t,
                target_id=tgt_id,
                relationship_type=rel,
                weight=1.0,
                is_suspicious=susp,
                metadata_json={"last_txn_ref": txn.transaction_ref},
            )
            db.add(link)
            created_or_updated.append(link)

    db.flush()
    return created_or_updated


def build_entity_graph(
    db: Session,
    *,
    customer_id: Optional[int] = None,
    case_id: Optional[int] = None,
    suspicious_only: bool = False,
    limit_links: int = 240,
) -> Dict[str, Any]:
    """
    Build a NetworkX graph from persisted entity_links and database entities,
    detect connected components & potential mule networks, and format nodes/edges
    for interactive React Flow rendering.
    """
    query = db.query(EntityLink)
    if suspicious_only:
        query = query.filter(EntityLink.is_suspicious.is_(True))

    links = query.order_by(EntityLink.is_suspicious.desc(), EntityLink.weight.desc()).limit(limit_links).all()

    # Optional scope by customer_id or case_id
    seed_nodes: Optional[Set[str]] = None
    if case_id is not None:
        from app.models.entities import Case, CaseAlert

        case = db.query(Case).filter(Case.id == case_id).first()
        if case:
            seed_nodes = {f"cust:{case.primary_customer_id}"}
            linked_alerts = (
                db.query(Alert)
                .join(CaseAlert, CaseAlert.alert_id == Alert.id)
                .filter(CaseAlert.case_id == case_id)
                .all()
            )
            for al in linked_alerts:
                seed_nodes.add(f"cust:{al.customer_id}")
                seed_nodes.add(f"txn:{al.transaction_id}")
    elif customer_id is not None:
        seed_nodes = {f"cust:{customer_id}"}

    full_graph = nx.Graph()
    for link in links:
        full_graph.add_edge(
            link.source_id,
            link.target_id,
            id=link.id,
            source_type=link.source_type,
            target_type=link.target_type,
            relationship_type=link.relationship_type,
            weight=link.weight,
            is_suspicious=link.is_suspicious,
        )

    # Expand 2-hop ego neighborhood if filtered to customer or case
    if seed_nodes:
        selected_nodes: Set[str] = set()
        for sn in seed_nodes:
            if sn in full_graph:
                ego = nx.ego_graph(full_graph, sn, radius=2)
                selected_nodes.update(ego.nodes())
        if selected_nodes:
            G = full_graph.subgraph(selected_nodes).copy()
        else:
            G = nx.Graph()
    else:
        G = full_graph

    # Connected components & mule network detection
    components = list(nx.connected_components(G))
    mule_networks: List[Dict[str, Any]] = []
    node_component_map: Dict[str, int] = {}

    for idx, comp in enumerate(components):
        comp_id = idx + 1
        for nid in comp:
            node_component_map[nid] = comp_id

        cust_nodes = [n for n in comp if n.startswith("cust:")]
        dev_nodes = [n for n in comp if n.startswith("dev:")]
        cp_nodes = [n for n in comp if n.startswith("cp:")]
        sub = G.subgraph(comp)
        susp_edges = sum(1 for _, _, d in sub.edges(data=True) if d.get("is_suspicious"))

        # Mule network heuristic: >= 2 customers connected via shared devices/beneficiaries + suspicious links
        shared_devices = [
            d for d in dev_nodes if sum(1 for nbr in sub.neighbors(d) if nbr.startswith("cust:") or nbr.startswith("acct:")) >= 2
        ]
        shared_cps = [
            c for c in cp_nodes if sum(1 for nbr in sub.neighbors(c) if nbr.startswith("acct:") or nbr.startswith("txn:")) >= 2
        ]
        if len(cust_nodes) >= 2 and (shared_devices or shared_cps or susp_edges >= 2):
            mule_networks.append(
                {
                    "component_id": comp_id,
                    "node_count": len(comp),
                    "customer_count": len(cust_nodes),
                    "shared_device_count": len(shared_devices),
                    "shared_beneficiary_count": len(shared_cps),
                    "suspicious_edge_count": susp_edges,
                    "risk_assessment": "High Mule Ring Risk" if len(cust_nodes) >= 3 or susp_edges >= 3 else "Elevated Shared Network",
                    "sample_nodes": list(comp)[:8],
                }
            )

    # Fetch rich metadata for nodes in graph
    cust_ids = [int(n.split(":")[1]) for n in G.nodes() if n.startswith("cust:")]
    acct_ids = [int(n.split(":")[1]) for n in G.nodes() if n.startswith("acct:")]
    dev_ids = [int(n.split(":")[1]) for n in G.nodes() if n.startswith("dev:")]
    cp_ids = [int(n.split(":")[1]) for n in G.nodes() if n.startswith("cp:")]
    txn_ids = [int(n.split(":")[1]) for n in G.nodes() if n.startswith("txn:")]

    customers = {c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()} if cust_ids else {}
    accounts = {a.id: a for a in db.query(Account).filter(Account.id.in_(acct_ids)).all()} if acct_ids else {}
    devices = {d.id: d for d in db.query(Device).filter(Device.id.in_(dev_ids)).all()} if dev_ids else {}
    counterparties = {cp.id: cp for cp in db.query(Counterparty).filter(Counterparty.id.in_(cp_ids)).all()} if cp_ids else {}
    txns = {t.id: t for t in db.query(Transaction).filter(Transaction.id.in_(txn_ids)).all()} if txn_ids else {}

    alerts_by_cust: Dict[int, int] = {}
    if cust_ids:
        for al in db.query(Alert).filter(Alert.customer_id.in_(cust_ids)).all():
            alerts_by_cust[al.customer_id] = alerts_by_cust.get(al.customer_id, 0) + 1

    # Deterministic layered layout by entity tier for clean React Flow presentation
    tier_x = {"customer": 40, "account": 310, "device": 580, "transaction": 850, "counterparty": 1120}
    tier_counters: Dict[str, int] = {"customer": 0, "account": 0, "device": 0, "transaction": 0, "counterparty": 0}

    rf_nodes: List[Dict[str, Any]] = []
    for nid in sorted(G.nodes()):
        prefix, raw_id = nid.split(":", 1)
        int_id = int(raw_id)
        degree = G.degree(nid)
        has_susp_edge = any(d.get("is_suspicious") for _, _, d in G.edges(nid, data=True))

        if prefix == "cust":
            etype = "customer"
            obj = customers.get(int_id)
            label = obj.full_name if obj else f"Customer #{int_id}"
            sublabel = f"{obj.external_id} • {obj.country}" if obj else "Customer"
            details = {
                "external_id": obj.external_id if obj else None,
                "risk_tier": obj.risk_tier if obj else "Low",
                "country": obj.country if obj else None,
                "linked_alerts": alerts_by_cust.get(int_id, 0),
            }
        elif prefix == "acct":
            etype = "account"
            obj = accounts.get(int_id)
            label = obj.account_number if obj else f"Account #{int_id}"
            sublabel = f"{obj.account_type} • ${obj.balance:,.0f}" if obj else "Account"
            details = {
                "account_number": obj.account_number if obj else None,
                "account_type": obj.account_type if obj else None,
                "balance": obj.balance if obj else 0,
            }
        elif prefix == "dev":
            etype = "device"
            obj = devices.get(int_id)
            label = obj.device_fingerprint if obj else f"Device #{int_id}"
            sublabel = f"{obj.device_type} • {obj.ip_address}" if obj else "Device"
            shared_count = sum(1 for nbr in G.neighbors(nid) if nbr.startswith("cust:"))
            details = {
                "os": obj.os if obj else None,
                "ip_address": obj.ip_address if obj else None,
                "location": f"{obj.location_city}, {obj.location_country}" if obj else None,
                "shared_customers": shared_count,
            }
        elif prefix == "cp":
            etype = "counterparty"
            obj = counterparties.get(int_id)
            label = obj.name if obj else f"Counterparty #{int_id}"
            sublabel = f"{obj.country} • {obj.risk_rating} Risk" if obj else "Beneficiary"
            shared_senders = sum(1 for nbr in G.neighbors(nid) if nbr.startswith("acct:") or nbr.startswith("txn:"))
            details = {
                "account_number": obj.account_number if obj else None,
                "bank_name": obj.bank_name if obj else None,
                "country": obj.country if obj else None,
                "risk_rating": obj.risk_rating if obj else "Medium",
                "is_new": obj.is_new if obj else False,
                "shared_senders": shared_senders,
            }
        else:
            etype = "transaction"
            obj = txns.get(int_id)
            label = obj.transaction_ref if obj else f"Txn #{int_id}"
            sublabel = f"${obj.amount:,.2f} • {obj.risk_category}" if obj else "Transaction"
            details = {
                "amount": obj.amount if obj else 0,
                "risk_score": obj.risk_score if obj else 0,
                "risk_category": obj.risk_category if obj else "Low",
                "pattern_label": obj.pattern_label if obj else None,
            }

        idx_in_tier = tier_counters[etype]
        tier_counters[etype] += 1
        y_offset = idx_in_tier * 115
        x_offset = tier_x[etype]

        rf_nodes.append(
            {
                "id": nid,
                "type": "entityNode",
                "position": {"x": x_offset, "y": y_offset},
                "data": {
                    "id": nid,
                    "entity_type": etype,
                    "label": label,
                    "sublabel": sublabel,
                    "degree": degree,
                    "is_suspicious": has_susp_edge,
                    "component_id": node_component_map.get(nid, 1),
                    "details": details,
                },
            }
        )

    rf_edges: List[Dict[str, Any]] = []
    for u, v, data in G.edges(data=True):
        is_susp = bool(data.get("is_suspicious"))
        rf_edges.append(
            {
                "id": f"e-{u}-{v}-{data.get('relationship_type')}",
                "source": u,
                "target": v,
                "label": data.get("relationship_type", "LINKED"),
                "animated": is_susp,
                "data": {
                    "relationship_type": data.get("relationship_type"),
                    "weight": data.get("weight", 1.0),
                    "is_suspicious": is_susp,
                },
            }
        )

    return {
        "nodes": rf_nodes,
        "edges": rf_edges,
        "stats": {
            "total_nodes": len(rf_nodes),
            "total_edges": len(rf_edges),
            "connected_components": len(components),
            "suspicious_edges": sum(1 for e in rf_edges if e["data"]["is_suspicious"]),
            "mule_networks_detected": len(mule_networks),
        },
        "mule_networks": mule_networks,
    }
