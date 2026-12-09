import sqlite3

from backend.audit_log import AuditLog, payload_hash
from backend.db import init_db


def seed(audit: AuditLog, count: int = 3) -> None:
    for index in range(count):
        audit.append(
            case_id="case_test",
            agent="Processor",
            payload_hash_value=payload_hash({"determination": index}),
            rule_versions="nl-rules-v1",
            confidence=0.95,
            disposition="DETERMINATION",
        )


def test_audit_hash_chain_verifies(settings):
    init_db(settings.db_path)
    audit = AuditLog(settings.db_path)
    seed(audit, 3)

    result = audit.verify_chain()
    assert result["ok"] is True
    assert result["entries"] == 3
    assert result["broken_id"] is None


def test_audit_chain_detects_changed_row(settings):
    init_db(settings.db_path)
    audit = AuditLog(settings.db_path)
    seed(audit, 3)

    connection = sqlite3.connect(settings.db_path)
    try:
        connection.execute(
            "UPDATE audit_entries SET disposition = 'TAMPERED' WHERE id = 2"
        )
        connection.commit()
    finally:
        connection.close()

    result = audit.verify_chain()
    assert result["ok"] is False
    assert result["broken_id"] == 2
