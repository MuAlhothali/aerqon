-- AERQON showcase queries. Open in HeidiSQL (or any PostgreSQL client)
-- connected to database "aerqon". Run one query at a time.
-- DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS.
SET search_path = aerqon, public;

-- 1. Every finding, in plain words, with its owner and verification result.
SELECT workspace_name, check_name, resource_name, severity, priority_band,
       remediation_state, verification, owner
FROM v_findings
ORDER BY workspace_name, priority_band, check_name;

-- 2. Proof of resolution: the FAIL that opened it and the later PASS that closed it.
SELECT * FROM v_resolution_proof ORDER BY workspace_name;

-- 3. Evaluation outcomes per snapshot. ACCESS_DENIED and PARTIAL_EVIDENCE stay
--    separate from FAIL and PASS.
SELECT workspace_name, snapshot, state, evaluations
FROM v_coverage
WHERE state <> 'NOT_APPLICABLE'
ORDER BY workspace_name, snapshot, state;

-- 4. The exact evidence behind one finding (the open PostgreSQL port on Meridian).
SELECT r.plain_name, res.resource_name, e.snapshot, e.state, ev.source_api,
       ev.observed_at, ev.observed_fields, s.source_name
FROM evaluation e
JOIN rule r              ON r.rule_id = e.rule_id AND r.version = e.rule_version
JOIN resource res        ON res.resource_pk = e.resource_pk
JOIN evidence_binding b  ON b.evaluation_pk = e.evaluation_pk
JOIN evidence ev         ON ev.evidence_pk = b.evidence_pk
JOIN evidence_source s   ON s.source_pk = b.source_pk
WHERE res.resource_id = 'sg-meridian-postgres' AND e.rule_id = 'SG-003'
ORDER BY e.evaluated_at;

-- 5. Which external controls each check speaks to (informative, not compliance).
SELECT r.plain_name, a.framework, a.control_id, c.title, a.strength
FROM rule_alignment a
JOIN rule r ON r.rule_id = a.rule_id AND r.version = a.version
JOIN framework_control c ON c.framework = a.framework AND c.control_id = a.control_id
ORDER BY r.plain_name, a.framework;

-- 6. The full history of every resolved finding, oldest first.
SELECT r.plain_name AS check_name, res.resource_name, t.event_type, t.event_at, t.actor_type, t.description
FROM timeline_event t
JOIN finding f    ON f.finding_pk = t.finding_pk
JOIN evaluation e ON e.evaluation_pk = f.evaluation_pk
JOIN rule r       ON r.rule_id = e.rule_id AND r.version = e.rule_version
JOIN resource res ON res.resource_pk = e.resource_pk
WHERE f.remediation_state = 'RESOLVED'
ORDER BY t.finding_pk, t.event_at;

-- 7. Try to cheat (expected to FAIL with an AERQON error): evidence is append-only.
-- UPDATE evidence SET observed_fields = '{"cidr":"10.0.0.0/8"}' WHERE evidence_pk = 1;
