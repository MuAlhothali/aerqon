-- Database-level trust tests. Run after 001_schema.sql and 002_seed.sql:
--   psql -v ON_ERROR_STOP=1 -f db/tests/trust-rules.sql
-- Every block tries something AERQON must refuse and fails the run if the
-- database accepts it. Prints one PASS line per rule.
SET search_path = aerqon, public;
\set QUIET on

CREATE OR REPLACE FUNCTION pg_temp.expect_rejected(label TEXT, statement TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN integrity_constraint_violation OR check_violation OR foreign_key_violation OR unique_violation OR not_null_violation THEN
    RAISE NOTICE 'PASS  %', label;
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL  % (the database accepted it)', label;
END $$;

BEGIN;
SELECT pg_temp.expect_rejected('evidence cannot be edited',
  $q$UPDATE evidence SET observed_fields = '{"cidr":"10.0.0.0/8"}' WHERE evidence_pk = 1$q$);
SELECT pg_temp.expect_rejected('evidence cannot be deleted',
  $q$DELETE FROM evidence WHERE evidence_pk = 1$q$);
SELECT pg_temp.expect_rejected('an evaluation cannot be flipped from FAIL to PASS',
  $q$UPDATE evaluation SET state = 'PASS' WHERE state = 'FAIL'$q$);
SELECT pg_temp.expect_rejected('timeline history cannot be rewritten',
  $q$DELETE FROM timeline_event$q$);
SELECT pg_temp.expect_rejected('evidence cannot be bound under another source (source swapping)',
  $q$INSERT INTO evidence_binding (evaluation_pk, evidence_pk, source_pk)
     SELECT e.evaluation_pk, ev.evidence_pk, (SELECT max(source_pk) FROM evidence_source WHERE source_pk <> ev.source_pk)
     FROM evaluation e, evidence ev WHERE NOT EXISTS (SELECT 1 FROM evidence_binding b WHERE b.evaluation_pk = e.evaluation_pk AND b.evidence_pk = ev.evidence_pk) LIMIT 1$q$);
SELECT pg_temp.expect_rejected('ACCESS_DENIED cannot become a finding',
  $q$INSERT INTO finding (finding_pk, finding_id, evaluation_pk, title, severity, confidence, priority_band, remediation_state, verification, first_seen_at, last_seen_at)
     SELECT 9001, 'test-denied', evaluation_pk, 'x', 'HIGH', 'LOW', 'P1', 'OPEN', 'NEW', now(), now() FROM evaluation WHERE state = 'ACCESS_DENIED' LIMIT 1$q$);
SELECT pg_temp.expect_rejected('a PASS cannot become a finding',
  $q$INSERT INTO finding (finding_pk, finding_id, evaluation_pk, title, severity, confidence, priority_band, remediation_state, verification, first_seen_at, last_seen_at)
     SELECT 9002, 'test-pass', evaluation_pk, 'x', 'HIGH', 'HIGH', 'P1', 'OPEN', 'NEW', now(), now() FROM evaluation e WHERE state = 'PASS' AND NOT EXISTS (SELECT 1 FROM finding f WHERE f.evaluation_pk = e.evaluation_pk) LIMIT 1$q$);
SELECT pg_temp.expect_rejected('RESOLVED without a proving evaluation is refused',
  $q$UPDATE finding SET remediation_state = 'RESOLVED', resolved_at = now() WHERE remediation_state = 'OPEN'$q$);
SELECT pg_temp.expect_rejected('RESOLVED by a still-failing recheck is refused',
  $q$UPDATE finding f SET remediation_state = 'RESOLVED', resolved_at = now(),
       resolving_evaluation_pk = (SELECT r.evaluation_pk FROM evaluation r JOIN evaluation o ON o.evaluation_pk = f.evaluation_pk
                                  WHERE r.snapshot = 'RECHECK' AND r.rule_id = o.rule_id AND r.resource_pk = o.resource_pk)
     WHERE verification = 'STILL_OPEN'$q$);
SELECT pg_temp.expect_rejected('RESOLVED by a PASS on a different resource is refused',
  $q$UPDATE finding SET remediation_state = 'RESOLVED', resolved_at = now(),
       resolving_evaluation_pk = (SELECT evaluation_pk FROM evaluation WHERE state = 'PASS' AND snapshot = 'RECHECK' AND rule_id = 'RDS-002' LIMIT 1)
     WHERE verification = 'STILL_OPEN' AND evaluation_pk IN (SELECT evaluation_pk FROM evaluation WHERE rule_id <> 'RDS-002')$q$);
SELECT pg_temp.expect_rejected('an owner cannot mark an action RESOLVED (reported fix is not proof)',
  $q$UPDATE remediation_action SET status = 'RESOLVED'$q$);
SELECT pg_temp.expect_rejected('unknown evaluation states are refused',
  $q$INSERT INTO evaluation SELECT 9003, 'x', assessment_id, snapshot, rule_id, rule_version, resource_pk, 'PROBABLY_FINE', severity, confidence, diagnostic_code, rationale, evaluated_at FROM evaluation LIMIT 1$q$);
SELECT pg_temp.expect_rejected('unknown data classifications are refused',
  $q$INSERT INTO assessment VALUES ('real-1', 'x', 'aerqon-core-1.5', 'CUSTOMER', '000000000000', ARRAY['us-east-1'], 'x', 'x', now())$q$);
SELECT pg_temp.expect_rejected('RESOLVED by a PASS from another assessment is refused',
  $q$WITH a AS (INSERT INTO assessment SELECT 'trust-other', workspace_name, pack_id, classification, account_placeholder, regions, trigger_reason, scope, assessed_at FROM assessment LIMIT 1 RETURNING 1),
          p AS (INSERT INTO evaluation SELECT 9101, 'trust-other-pass', 'trust-other', 'RECHECK', o.rule_id, o.rule_version, o.resource_pk, 'PASS', o.severity, 'HIGH', 'X', 'x', o.evaluated_at + interval '1 day'
                FROM finding f JOIN evaluation o ON o.evaluation_pk = f.evaluation_pk, a WHERE f.verification = 'STILL_OPEN' LIMIT 1 RETURNING 1)
     UPDATE finding SET remediation_state = 'RESOLVED', resolved_at = now(), resolving_evaluation_pk = 9101
     WHERE finding_pk = (SELECT min(finding_pk) FROM finding, p WHERE verification = 'STILL_OPEN')$q$);
SELECT pg_temp.expect_rejected('RESOLVED by a PASS bound to no evidence is refused',
  $q$WITH p AS (INSERT INTO evaluation SELECT 9102, 'trust-bare-pass', o.assessment_id, 'RECHECK', o.rule_id, o.rule_version, o.resource_pk, 'PASS', o.severity, 'HIGH', 'X', 'x', o.evaluated_at + interval '1 day'
                FROM finding f JOIN evaluation o ON o.evaluation_pk = f.evaluation_pk WHERE f.verification = 'STILL_OPEN' LIMIT 1 RETURNING 1)
     UPDATE finding SET remediation_state = 'RESOLVED', resolved_at = now(), resolving_evaluation_pk = 9102
     WHERE finding_pk = (SELECT min(finding_pk) FROM finding, p WHERE verification = 'STILL_OPEN')$q$);
SELECT pg_temp.expect_rejected('evidence of another resource cannot be bound to an evaluation',
  $q$INSERT INTO evidence_binding (evaluation_pk, evidence_pk, source_pk)
     SELECT e.evaluation_pk, ev.evidence_pk, ev.source_pk FROM evaluation e JOIN evidence ev ON ev.resource_pk <> e.resource_pk LIMIT 1$q$);
SELECT pg_temp.expect_rejected('evidence observed after the evaluation cannot be bound to it',
  $q$INSERT INTO evidence_binding (evaluation_pk, evidence_pk, source_pk)
     SELECT e.evaluation_pk, ev.evidence_pk, ev.source_pk FROM evaluation e JOIN evidence ev ON ev.resource_pk = e.resource_pk AND ev.observed_at > e.evaluated_at
     WHERE NOT EXISTS (SELECT 1 FROM evidence_binding b WHERE b.evaluation_pk = e.evaluation_pk AND b.evidence_pk = ev.evidence_pk) LIMIT 1$q$);
SELECT pg_temp.expect_rejected('TRUNCATE cannot erase append-only history',
  $q$TRUNCATE timeline_event$q$);
SELECT pg_temp.expect_rejected('a resolution cannot predate detection',
  $q$UPDATE finding SET resolved_at = first_seen_at - interval '1 year' WHERE remediation_state = 'RESOLVED'$q$);
ROLLBACK;

-- Positive check: every resolved finding has a later PASS with fresh evidence.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM v_resolution_proof WHERE recheck_state <> 'PASS' OR recheck_at <= baseline_at OR fresh_evidence_items = 0) THEN
    RAISE EXCEPTION 'FAIL  a resolved finding lacks fresh passing proof';
  END IF;
  RAISE NOTICE 'PASS  every RESOLVED finding has a later PASS bound to fresh evidence';
END $$;
