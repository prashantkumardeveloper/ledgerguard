import io
from app.services.rule_engine import evaluate_single_rule
from ml.pipeline import AMLRiskModelService


def _login(client, email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_health_and_unauthenticated_guard(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"

    unauth = client.get("/api/v1/transactions")
    assert unauth.status_code == 401


def test_auth_flows_and_rbac_enforcement(client):
    analyst_token = _login(client, "analyst@ledgerguard.demo", "Analyst@LG2026!")
    supervisor_token = _login(client, "supervisor@ledgerguard.demo", "Supervisor@LG2026!")
    admin_token = _login(client, "admin@ledgerguard.demo", "Admin@LG2026!")

    # Analyst cannot view audit logs or create users
    assert (
        client.get("/api/v1/audit", headers={"Authorization": f"Bearer {analyst_token}"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/users",
            headers={"Authorization": f"Bearer {analyst_token}"},
            json={
                "email": "blocked@ledgerguard.demo",
                "full_name": "Blocked User",
                "password": "Password123!",
                "role_name": "Admin",
            },
        ).status_code
        == 403
    )

    # Supervisor can view audit logs
    assert (
        client.get("/api/v1/audit", headers={"Authorization": f"Bearer {supervisor_token}"}).status_code
        == 200
    )

    # Admin can list and create users; invalid role rejected
    assert (
        client.get("/api/v1/users", headers={"Authorization": f"Bearer {admin_token}"}).status_code
        == 200
    )
    bad_role = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "email": "badrole@ledgerguard.demo",
            "full_name": "Bad Role",
            "password": "Password123!",
            "role_name": "SuperKing",
        },
    )
    assert bad_role.status_code == 422

    # Register & forgot/reset password flow
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "new.analyst@ledgerguard.demo",
            "full_name": "New Analyst",
            "password": "Password123!",
            "department": "AML",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["role_name"] == "Analyst"

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "new.analyst@ledgerguard.demo"})
    assert forgot.status_code == 200
    reset_tok = forgot.json()["reset_token_preview"]
    assert reset_tok

    reset = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "new.analyst@ledgerguard.demo",
            "reset_token": reset_tok,
            "new_password": "NewPassword456!",
        },
    )
    assert reset.status_code == 200
    _login(client, "new.analyst@ledgerguard.demo", "NewPassword456!")


def test_rule_engine_unit_and_maker_checker_workflow(client):
    # Unit checks for rule evaluator
    hit = evaluate_single_rule(
        "STRUCTURING_PATTERN",
        {"min_band": 8500, "max_band": 9999, "min_count_24h": 2},
        {"txn_count_24h": 3},
        9750.0,
        "Completed",
    )
    assert hit is not None and "Structuring band" in hit

    miss = evaluate_single_rule("HIGH_VALUE", {"threshold_amount": 50000}, {}, 1200.0, "Completed")
    assert miss is None

    admin_token = _login(client, "admin@ledgerguard.demo", "Admin@LG2026!")
    sup_token = _login(client, "supervisor@ledgerguard.demo", "Supervisor@LG2026!")

    rules_res = client.get("/api/v1/rules", headers={"Authorization": f"Bearer {admin_token}"})
    assert rules_res.status_code == 200
    rule_id = rules_res.json()["items"][0]["id"]

    # Request maker-checker update as Admin
    req = client.patch(
        f"/api/v1/rules/{rule_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "threshold_config": {"threshold_amount": 16000, "currency": "USD"},
            "change_summary": "Tighten high-value rule",
            "require_approval": True,
        },
    )
    assert req.status_code == 200
    approval_id = req.json()["approval_id"]

    # Supervisor approves
    dec = client.post(
        f"/api/v1/rules/approvals/{approval_id}/decide",
        headers={"Authorization": f"Bearer {sup_token}"},
        json={"decision": "Approved", "comments": "Approved by compliance supervisor"},
    )
    assert dec.status_code == 200
    assert dec.json()["status"] == "Approved"

    # Synthetic rule test endpoint
    test_res = client.post(
        "/api/v1/rules/test",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"rule_type": "HIGH_VALUE", "threshold_config": {"threshold_amount": 10000}, "limit": 100},
    )
    assert test_res.status_code == 200
    assert test_res.json()["total_tested"] > 0


def test_transaction_ingestion_idempotency_csv_and_edge_cases(client):
    token = _login(client, "analyst@ledgerguard.demo", "Analyst@LG2026!")
    headers = {"Authorization": f"Bearer {token}"}

    # Invalid negative amount
    bad = client.post(
        "/api/v1/transactions",
        headers=headers,
        json={"idempotency_key": "bad-txn-1", "amount": -50, "currency": "USD"},
    )
    assert bad.status_code == 422

    # Valid high-risk transaction
    payload = {
        "idempotency_key": "e2e-idem-001",
        "amount": 28500,
        "currency": "USD",
        "location_city": "Panama City",
        "location_country": "Panama",
        "counterparty_name": "Shell Offshore Test",
        "counterparty_account": "CP-TEST-9911",
        "counterparty_country": "Panama",
        "device_fingerprint": "DEV-FP-TEST-01",
        "status": "Completed",
    }
    created = client.post("/api/v1/transactions", headers=headers, json=payload)
    assert created.status_code == 201
    body = created.json()
    assert body["transaction"]["risk_score"] >= 30
    assert body["pipeline"]["alert_ref"] is not None

    # Duplicate idempotency key returns 409
    dup = client.post("/api/v1/transactions", headers=headers, json=payload)
    assert dup.status_code == 409

    # CSV upload with valid + duplicate + invalid rows
    csv_text = (
        "idempotency_key,amount,currency,location_city,location_country,counterparty_country\n"
        "csv-row-1,19500,USD,George Town,Cayman Islands,Cayman Islands\n"
        "csv-row-1,19500,USD,George Town,Cayman Islands,Cayman Islands\n"
        "csv-bad,-10,USD,Mumbai,India,India\n"
    )
    csv_res = client.post(
        "/api/v1/transactions/upload-csv",
        headers=headers,
        files={"file": ("batch.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")},
    )
    assert csv_res.status_code == 200
    assert csv_res.json()["imported"] == 1
    assert csv_res.json()["duplicates_skipped"] == 1
    assert len(csv_res.json()["errors"]) == 1

    # Empty dataset filter edge case
    empty_res = client.get("/api/v1/transactions?search=NON_EXISTENT_XYZ_9999", headers=headers)
    assert empty_res.status_code == 200
    assert empty_res.json()["items"] == []


def test_simulator_ml_graph_case_pdf_and_audit(client, tmp_path):
    admin_token = _login(client, "admin@ledgerguard.demo", "Admin@LG2026!")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Simulator batch
    sim = client.post("/api/v1/simulator/generate", headers=headers, json={"count": 40, "seed": 77})
    assert sim.status_code == 200
    assert sim.json()["transactions_generated"] == 40

    patterns = client.get("/api/v1/simulator/patterns", headers=headers)
    assert patterns.status_code == 200
    assert len(patterns.json()["patterns"]) >= 2

    # 2. ML Evaluation + Review Budget + Fallback verification
    eval_res = client.get("/api/v1/models/evaluation?review_budget=0.20", headers=headers)
    assert eval_res.status_code == 200
    ev = eval_res.json()["evaluation"]
    assert 0.5 <= ev["roc_auc"] <= 1.0
    assert ev["active_budget_evaluation"]["review_capacity_pct"] == 20.0

    # Verify transparent rule-based fallback works if model is None
    svc = AMLRiskModelService(tmp_path / "artifacts")
    svc.model = None
    fallback_score = svc.score_features({"amount": 30000, "is_new_beneficiary": 1, "shared_device_accounts": 4})
    assert fallback_score.risk_score >= 50
    assert "Fallback" in fallback_score.algorithm

    # 3. Entity graph
    graph_res = client.get("/api/v1/entities/graph", headers=headers)
    assert graph_res.status_code == 200
    assert graph_res.json()["stats"]["total_nodes"] > 0

    # 4. Case workflow: list -> detail -> note -> evidence -> disposition -> narrative -> PDF
    cases_res = client.get("/api/v1/cases", headers=headers)
    assert cases_res.status_code == 200
    assert len(cases_res.json()["items"]) > 0
    case_id = cases_res.json()["items"][0]["id"]

    wb = client.get(f"/api/v1/cases/{case_id}", headers=headers)
    assert wb.status_code == 200

    note = client.post(
        f"/api/v1/cases/{case_id}/notes",
        headers=headers,
        json={"note": "Verified beneficiary jurisdiction mismatch during QA run."},
    )
    assert note.status_code == 200

    evd = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        headers=headers,
        json={"title": "SWIFT MT103 Log", "evidence_type": "Document", "description": "Synthetic wire trace"},
    )
    assert evd.status_code == 201

    disp = client.patch(
        f"/api/v1/cases/{case_id}",
        headers=headers,
        json={"disposition": "Escalated", "rationale": "Multiple AML typologies confirmed"},
    )
    assert disp.status_code == 200
    assert disp.json()["disposition"] == "Escalated"

    nar = client.post(f"/api/v1/cases/{case_id}/narrative", headers=headers)
    assert nar.status_code == 200
    assert "DRAFT" in nar.json()["narrative"]
    assert "REQUIRING_ANALYST" in nar.json()["status"]

    pdf = client.get(f"/api/v1/cases/{case_id}/evidence-pack", headers=headers)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content[:5] == b"%PDF-"

    # 5. Audit trail recorded & immutable (DELETE not allowed)
    audit = client.get("/api/v1/audit?page_size=20", headers=headers)
    assert audit.status_code == 200
    actions = {item["action"] for item in audit.json()["items"]}
    assert "EVIDENCE_PACK_GENERATED" in actions

    assert client.delete("/api/v1/audit", headers=headers).status_code == 405

    # 6. Support inquiry public endpoint
    sup_bad = client.post(
        "/api/v1/support/inquiries",
        json={"name": "QA", "email": "not-an-email", "subject": "Hi", "message": "Too short"},
    )
    assert sup_bad.status_code == 422

    sup = client.post(
        "/api/v1/support/inquiries",
        json={
            "name": "QA Reviewer",
            "email": "qa@example.com",
            "subject": "Integration test inquiry",
            "message": "Verifying backend support inquiry persistence works properly.",
        },
    )
    assert sup.status_code == 201
