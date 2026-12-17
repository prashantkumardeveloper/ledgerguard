from __future__ import annotations

import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional


FIRST_NAMES = [
    "Aarav", "Priya", "Rohan", "Meera", "Vikram", "Ananya", "Siddharth", "Kavita",
    "Neha", "Arjun", "Elena", "Marcus", "Sofia", "Daniel", "Hannah", "Lucas",
    "Zara", "Liam", "Nadia", "Oliver", "Ishaan", "Diya", "Karan", "Riya",
]

LAST_NAMES = [
    "Sharma", "Patel", "Verma", "Nair", "Iyer", "Mehta", "Gupta", "Reddy",
    "Chen", "Rodriguez", "Walker", "Bennett", "Kowalski", "Alvarez", "Brooks", "Khan",
]

NORMAL_CITIES = [
    ("Mumbai", "India"),
    ("Bengaluru", "India"),
    ("New Delhi", "India"),
    ("New York", "United States"),
    ("London", "United Kingdom"),
    ("Singapore", "Singapore"),
    ("Toronto", "Canada"),
    ("Frankfurt", "Germany"),
]

HIGH_RISK_CORRIDORS = [
    ("George Town", "Cayman Islands"),
    ("Panama City", "Panama"),
    ("Road Town", "British Virgin Islands"),
    ("Limassol", "Cyprus"),
    ("Dubai", "United Arab Emirates"),
    ("Lagos", "Nigeria"),
]

BANKS = [
    "Meridian Commercial Bank",
    "Apex Clearing Trust",
    "Continental Ledger Bank",
    "Pacific Trade Finance",
    "Nordic Settlement Corp",
    "Horizon Cooperative Bank",
]

CHANNELS = ["WEB", "MOBILE_APP", "API_WIRE", "OPEN_BANKING"]
TXN_TYPES = ["WIRE_TRANSFER", "ACH_CREDIT", "IMPS", "FAST_PAYMENT", "CARD_TRANSFER"]


def generate_synthetic_entities(
    rng: random.Random,
    num_customers: int = 18,
    num_counterparties: int = 14,
    num_devices: int = 14,
) -> Dict[str, List[Dict[str, Any]]]:
    customers = []
    accounts = []
    for i in range(num_customers):
        fname = rng.choice(FIRST_NAMES)
        lname = rng.choice(LAST_NAMES)
        city, country = rng.choice(NORMAL_CITIES)
        ext_id = f"CUST-SYN-{1000 + i}"
        cust = {
            "external_id": ext_id,
            "full_name": f"{fname} {lname}",
            "email": f"{fname.lower()}.{lname.lower()}.{i}@synthetic.ledgerguard.local",
            "phone": f"+91-98{rng.randint(10000000, 99999999)}",
            "country": country,
            "city": city,
            "risk_tier": rng.choices(["Low", "Medium", "High"], weights=[0.68, 0.24, 0.08])[0],
            "kyc_status": "Verified",
            "account_age_days": rng.randint(45, 1600),
            "segment": rng.choice(["Retail", "SME", "Private Banking", "FinTech Wallet"]),
        }
        customers.append(cust)
        accounts.append({
            "customer_external_id": ext_id,
            "account_number": f"LG-{rng.randint(10000000, 99999999)}",
            "account_type": rng.choice(["Checking", "Business Current", "Treasury"]),
            "currency": "USD",
            "balance": round(rng.uniform(12000, 280000), 2),
        })

    counterparties = []
    for j in range(num_counterparties):
        is_elevated = j >= num_counterparties - 4
        city, country = rng.choice(HIGH_RISK_CORRIDORS if is_elevated else NORMAL_CITIES)
        counterparties.append({
            "name": f"{rng.choice(['Orion', 'Vanguard', 'Vertex', 'Atlas', 'Zenith', 'Nova', 'Crescent', 'Kestrel'])} {rng.choice(['Holdings', 'Trading', 'Logistics', 'Exports', 'Ventures', 'Pay'])} #{j + 1}",
            "account_number": f"CP-{rng.randint(10000000, 99999999)}",
            "bank_name": rng.choice(BANKS),
            "country": country,
            "risk_rating": "High" if is_elevated else rng.choice(["Low", "Medium"]),
            "is_new": j >= num_counterparties - 5,
        })

    devices = []
    for k in range(num_devices):
        city, country = rng.choice(NORMAL_CITIES)
        devices.append({
            "device_fingerprint": f"DEV-FP-{uuid.uuid4().hex[:10].upper()}",
            "device_type": rng.choice(["Mobile", "Desktop", "API Client"]),
            "os": rng.choice(["Android 14", "iOS 18", "Windows 11", "macOS 15"]),
            "ip_address": f"10.{rng.randint(10, 240)}.{rng.randint(1, 250)}.{rng.randint(2, 250)}",
            "location_city": city,
            "location_country": country,
        })

    return {
        "customers": customers,
        "accounts": accounts,
        "counterparties": counterparties,
        "devices": devices,
    }


def generate_synthetic_transactions(
    count: int = 100,
    seed: Optional[int] = None,
    customers: Optional[List[Dict[str, Any]]] = None,
    counterparties: Optional[List[Dict[str, Any]]] = None,
    devices: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Generate `count` synthetic transactions with planted AML & fraud scenarios:
    - structuring
    - mule_network
    - velocity_burst
    - new_beneficiary_anomaly
    - shared_device
    - geographic_anomaly
    """
    rng = random.Random(seed)
    entities = None
    if not customers or not counterparties or not devices:
        entities = generate_synthetic_entities(rng)
        customers = entities["customers"]
        counterparties = entities["counterparties"]
        devices = entities["devices"]

    now = datetime.now(timezone.utc)
    txns: List[Dict[str, Any]] = []
    pattern_summary: Dict[str, int] = {
        "structuring": 0,
        "mule_network": 0,
        "velocity_burst": 0,
        "new_beneficiary_anomaly": 0,
        "shared_device": 0,
        "geographic_anomaly": 0,
        "baseline_legitimate": 0,
    }

    # Reserve ~24% of transactions for realistic planted AML/fraud patterns
    suspicious_target = max(6, int(count * 0.24))
    legit_target = max(0, count - suspicious_target)

    # 1. Baseline legitimate transactions
    for i in range(legit_target):
        cust = rng.choice(customers)
        cp = rng.choice([c for c in counterparties if c.get("risk_rating") != "High"] or counterparties)
        dev = devices[customers.index(cust) % len(devices)]
        occurred = now - timedelta(hours=rng.uniform(1, 168))
        txns.append({
            "idempotency_key": f"sim-{uuid.uuid4().hex}",
            "customer_external_id": cust["external_id"],
            "counterparty_account": cp["account_number"],
            "device_fingerprint": dev["device_fingerprint"],
            "amount": round(rng.uniform(45, 4200), 2),
            "currency": "USD",
            "txn_type": rng.choice(TXN_TYPES),
            "channel": rng.choice(CHANNELS),
            "location_city": cust.get("city", "Mumbai"),
            "location_country": cust.get("country", "India"),
            "status": "Completed",
            "pattern_label": None,
            "occurred_at": occurred,
        })
        pattern_summary["baseline_legitimate"] += 1

    # 2. Planted suspicious patterns
    if suspicious_target > 0:
        per_pattern = max(1, suspicious_target // 6)
        remaining = suspicious_target

        # Pattern A: Structuring (split amounts $8,900 - $9,920 to avoid $10k threshold)
        n_struct = min(remaining, max(3, per_pattern))
        struct_cust = customers[0]
        struct_cp = counterparties[-1]
        struct_dev = devices[0]
        base_time = now - timedelta(hours=3)
        for k in range(n_struct):
            txns.append({
                "idempotency_key": f"sim-struct-{uuid.uuid4().hex}",
                "customer_external_id": struct_cust["external_id"],
                "counterparty_account": struct_cp["account_number"],
                "device_fingerprint": struct_dev["device_fingerprint"],
                "amount": round(rng.uniform(8950, 9920), 2),
                "currency": "USD",
                "txn_type": "WIRE_TRANSFER",
                "channel": "WEB",
                "location_city": struct_cust.get("city", "Mumbai"),
                "location_country": struct_cust.get("country", "India"),
                "status": "Completed",
                "pattern_label": "structuring",
                "occurred_at": base_time + timedelta(minutes=k * 12),
            })
            pattern_summary["structuring"] += 1
        remaining -= n_struct

        # Pattern B: Mule account network (multiple customers funneling to shared risky beneficiaries)
        n_mule = min(remaining, max(3, per_pattern))
        mule_custs = customers[1:5] if len(customers) >= 5 else customers
        mule_cp = counterparties[-2] if len(counterparties) >= 2 else counterparties[0]
        mule_dev = devices[1 % len(devices)]
        for k in range(n_mule):
            mc = mule_custs[k % len(mule_custs)]
            txns.append({
                "idempotency_key": f"sim-mule-{uuid.uuid4().hex}",
                "customer_external_id": mc["external_id"],
                "counterparty_account": mule_cp["account_number"],
                "device_fingerprint": mule_dev["device_fingerprint"],
                "amount": round(rng.uniform(6200, 24500), 2),
                "currency": "USD",
                "txn_type": "WIRE_TRANSFER",
                "channel": "API_WIRE",
                "location_city": mc.get("city", "New York"),
                "location_country": mc.get("country", "United States"),
                "status": "Completed",
                "pattern_label": "mule_network",
                "occurred_at": now - timedelta(minutes=rng.randint(15, 180)),
            })
            pattern_summary["mule_network"] += 1
        remaining -= n_mule

        # Pattern C: Unusual velocity burst
        n_vel = min(remaining, max(4, per_pattern))
        vel_cust = customers[5 % len(customers)]
        vel_dev = devices[2 % len(devices)]
        vel_start = now - timedelta(minutes=40)
        for k in range(n_vel):
            cp = counterparties[(k + 2) % len(counterparties)]
            txns.append({
                "idempotency_key": f"sim-vel-{uuid.uuid4().hex}",
                "customer_external_id": vel_cust["external_id"],
                "counterparty_account": cp["account_number"],
                "device_fingerprint": vel_dev["device_fingerprint"],
                "amount": round(rng.uniform(2200, 7400), 2),
                "currency": "USD",
                "txn_type": "FAST_PAYMENT",
                "channel": "MOBILE_APP",
                "location_city": vel_cust.get("city", "London"),
                "location_country": vel_cust.get("country", "United Kingdom"),
                "status": "Failed" if k == 0 else "Completed",
                "pattern_label": "velocity_burst",
                "occurred_at": vel_start + timedelta(minutes=k * 4),
            })
            pattern_summary["velocity_burst"] += 1
        remaining -= n_vel

        # Pattern D: New beneficiary large transfer anomaly
        n_new_ben = min(remaining, max(2, per_pattern))
        new_bens = [c for c in counterparties if c.get("is_new")] or counterparties[-2:]
        for k in range(n_new_ben):
            cust = customers[(6 + k) % len(customers)]
            cp = new_bens[k % len(new_bens)]
            dev = devices[(6 + k) % len(devices)]
            txns.append({
                "idempotency_key": f"sim-newben-{uuid.uuid4().hex}",
                "customer_external_id": cust["external_id"],
                "counterparty_account": cp["account_number"],
                "device_fingerprint": dev["device_fingerprint"],
                "amount": round(rng.uniform(22000, 68000), 2),
                "currency": "USD",
                "txn_type": "WIRE_TRANSFER",
                "channel": "WEB",
                "location_city": cust.get("city", "Singapore"),
                "location_country": cust.get("country", "Singapore"),
                "status": "Completed",
                "pattern_label": "new_beneficiary_anomaly",
                "occurred_at": now - timedelta(hours=rng.uniform(0.5, 6)),
            })
            pattern_summary["new_beneficiary_anomaly"] += 1
        remaining -= n_new_ben

        # Pattern E: Shared device ring across multiple accounts
        n_shared = min(remaining, max(3, per_pattern))
        shared_dev = devices[3 % len(devices)]
        for k in range(n_shared):
            cust = customers[(8 + k) % len(customers)]
            cp = counterparties[-3 % len(counterparties)]
            txns.append({
                "idempotency_key": f"sim-shareddev-{uuid.uuid4().hex}",
                "customer_external_id": cust["external_id"],
                "counterparty_account": cp["account_number"],
                "device_fingerprint": shared_dev["device_fingerprint"],
                "amount": round(rng.uniform(4800, 18500), 2),
                "currency": "USD",
                "txn_type": "ACH_CREDIT",
                "channel": "MOBILE_APP",
                "location_city": cust.get("city", "Bengaluru"),
                "location_country": cust.get("country", "India"),
                "status": "Completed",
                "pattern_label": "shared_device",
                "occurred_at": now - timedelta(minutes=rng.randint(10, 90)),
            })
            pattern_summary["shared_device"] += 1
        remaining -= n_shared

        # Pattern F: Geographic anomalies + repeated failed attempts
        n_geo = max(0, remaining)
        for k in range(n_geo):
            cust = customers[(11 + k) % len(customers)]
            cp = counterparties[-1]
            dev = devices[(11 + k) % len(devices)]
            h_city, h_country = rng.choice(HIGH_RISK_CORRIDORS)
            is_failed = (k % 3 == 0)
            txns.append({
                "idempotency_key": f"sim-geo-{uuid.uuid4().hex}",
                "customer_external_id": cust["external_id"],
                "counterparty_account": cp["account_number"],
                "device_fingerprint": dev["device_fingerprint"],
                "amount": round(rng.uniform(11500, 42000), 2),
                "currency": "USD",
                "txn_type": "WIRE_TRANSFER",
                "channel": "WEB",
                "location_city": h_city,
                "location_country": h_country,
                "status": "Failed" if is_failed else "Completed",
                "pattern_label": "geographic_anomaly",
                "occurred_at": now - timedelta(minutes=rng.randint(5, 120)),
            })
            pattern_summary["geographic_anomaly"] += 1

    # Chronological order so rolling features compute accurately!
    txns.sort(key=lambda item: item["occurred_at"])
    return {
        "entities": entities,
        "transactions": txns,
        "pattern_summary": pattern_summary,
    }
