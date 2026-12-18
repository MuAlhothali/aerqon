-- AERQON persistent store (PostgreSQL 16+).
-- DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS.
--
-- Fourteen tables implement the ER model of the project report. The trust
-- rules that the TypeScript and Python engines enforce in code are enforced
-- here a second time by the database itself:
--   * evidence, evaluations, evidence bindings and timeline events are
--     append-only (UPDATE and DELETE are rejected by triggers);
--   * an evaluation may only bind evidence collected by the same source,
--     enforced by a composite foreign key;
--   * a finding can only come from a FAIL evaluation (ACCESS_DENIED, UNKNOWN
--     or missing evidence never become findings);
--   * an evaluation may only bind evidence of its own assessment and resource,
--     observed no later than the evaluation itself;
--   * a finding can only be RESOLVED by a later PASS evaluation of the same
--     assessment, rule, rule version and resource that is bound to fresh
--     evidence (a reported fix is never proof);
--   * TRUNCATE is refused on the append-only tables as well;
--   * a remediation action can never mark itself RESOLVED or REOPENED.

CREATE SCHEMA IF NOT EXISTS aerqon;
SET search_path = aerqon, public;

-- ---------------------------------------------------------------- catalogue
CREATE TABLE rule_pack (
  pack_id       TEXT PRIMARY KEY,
  released_in   TEXT NOT NULL,
  description   TEXT NOT NULL
);

CREATE TABLE rule (
  rule_id            TEXT NOT NULL,
  version            TEXT NOT NULL,
  plain_name         TEXT NOT NULL,
  title              TEXT NOT NULL,
  service            TEXT NOT NULL CHECK (service IN ('EC2', 'S3', 'RDS')),
  resource_type      TEXT NOT NULL,
  default_severity   TEXT NOT NULL CHECK (default_severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  required_evidence  TEXT[] NOT NULL,
  verification       TEXT NOT NULL,
  PRIMARY KEY (rule_id, version)
);

CREATE TABLE pack_rule (
  pack_id   TEXT NOT NULL REFERENCES rule_pack (pack_id),
  rule_id   TEXT NOT NULL,
  version   TEXT NOT NULL,
  PRIMARY KEY (pack_id, rule_id, version),
  FOREIGN KEY (rule_id, version) REFERENCES rule (rule_id, version)
);

CREATE TABLE framework_control (
  framework   TEXT NOT NULL,
  control_id  TEXT NOT NULL,
  title       TEXT NOT NULL,
  publisher   TEXT NOT NULL,
  version     TEXT NOT NULL,
  url         TEXT NOT NULL,
  PRIMARY KEY (framework, control_id)
);

CREATE TABLE rule_alignment (
  rule_id     TEXT NOT NULL,
  version     TEXT NOT NULL,
  framework   TEXT NOT NULL,
  control_id  TEXT NOT NULL,
  strength    TEXT NOT NULL CHECK (strength IN ('EQUIVALENT', 'PARTIAL', 'RELATED')),
  note        TEXT,
  PRIMARY KEY (rule_id, version, framework, control_id),
  FOREIGN KEY (rule_id, version) REFERENCES rule (rule_id, version),
  FOREIGN KEY (framework, control_id) REFERENCES framework_control (framework, control_id)
);

-- --------------------------------------------------------------- assessments
CREATE TABLE assessment (
  assessment_id        TEXT PRIMARY KEY,
  workspace_name       TEXT NOT NULL,
  pack_id              TEXT NOT NULL REFERENCES rule_pack (pack_id),
  classification       TEXT NOT NULL CHECK (classification IN ('SYNTHETIC', 'OWNER_ACCOUNT')),
  account_placeholder  TEXT NOT NULL,
  regions              TEXT[] NOT NULL,
  trigger_reason       TEXT NOT NULL,
  scope                TEXT NOT NULL,
  assessed_at          TIMESTAMPTZ NOT NULL
);

-- One row per evidence snapshot. A recheck is a new snapshot of a source,
-- never an edit of the earlier one.
CREATE TABLE evidence_source (
  source_pk         INTEGER PRIMARY KEY,
  assessment_id     TEXT NOT NULL REFERENCES assessment (assessment_id),
  source_id         TEXT NOT NULL,
  snapshot          TEXT NOT NULL CHECK (snapshot IN ('BASELINE', 'RECHECK')),
  source_type       TEXT NOT NULL,
  source_name       TEXT NOT NULL,
  source_version    TEXT NOT NULL,
  importer_version  TEXT NOT NULL,
  collected_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (assessment_id, source_id, collected_at)
);

CREATE TABLE resource (
  resource_pk    INTEGER PRIMARY KEY,
  service        TEXT NOT NULL,
  resource_type  TEXT NOT NULL,
  resource_id    TEXT NOT NULL,
  resource_name  TEXT NOT NULL,
  account        TEXT NOT NULL,
  region         TEXT NOT NULL,
  UNIQUE (service, resource_type, resource_id, account, region)
);

CREATE TABLE evidence (
  evidence_pk      INTEGER PRIMARY KEY,
  evidence_id      TEXT NOT NULL UNIQUE,         -- canonical content identity
  source_pk        INTEGER NOT NULL REFERENCES evidence_source (source_pk),
  resource_pk      INTEGER NOT NULL REFERENCES resource (resource_pk),
  source_api       TEXT NOT NULL,
  observed_at      TIMESTAMPTZ NOT NULL,
  observed_fields  JSONB NOT NULL,
  completeness     TEXT NOT NULL CHECK (completeness IN ('COMPLETE', 'PARTIAL', 'INSUFFICIENT')),
  retrieval_state  TEXT NOT NULL CHECK (retrieval_state IN ('RETRIEVED', 'ACCESS_DENIED', 'UNAVAILABLE')),
  UNIQUE (evidence_pk, source_pk)
);

CREATE TABLE evaluation (
  evaluation_pk    INTEGER PRIMARY KEY,
  evaluation_id    TEXT NOT NULL UNIQUE,         -- canonical content identity
  assessment_id    TEXT NOT NULL REFERENCES assessment (assessment_id),
  snapshot         TEXT NOT NULL CHECK (snapshot IN ('BASELINE', 'RECHECK')),
  rule_id          TEXT NOT NULL,
  rule_version     TEXT NOT NULL,
  resource_pk      INTEGER NOT NULL REFERENCES resource (resource_pk),
  state            TEXT NOT NULL CHECK (state IN ('PASS', 'FAIL', 'UNKNOWN', 'NOT_EVALUATED', 'ACCESS_DENIED', 'PARTIAL_EVIDENCE', 'NOT_APPLICABLE')),
  severity         TEXT NOT NULL,
  confidence       TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW')),
  diagnostic_code  TEXT NOT NULL,
  rationale        TEXT NOT NULL,
  evaluated_at     TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (rule_id, rule_version) REFERENCES rule (rule_id, version)
);

-- The composite foreign key makes it impossible to bind evidence under a
-- source other than the one that collected it.
CREATE TABLE evidence_binding (
  evaluation_pk  INTEGER NOT NULL REFERENCES evaluation (evaluation_pk),
  evidence_pk    INTEGER NOT NULL,
  source_pk      INTEGER NOT NULL,
  PRIMARY KEY (evaluation_pk, evidence_pk),
  FOREIGN KEY (evidence_pk, source_pk) REFERENCES evidence (evidence_pk, source_pk)
);

-- --------------------------------------------------------------- remediation
CREATE TABLE finding (
  finding_pk               INTEGER PRIMARY KEY,
  finding_id               TEXT NOT NULL UNIQUE,
  evaluation_pk            INTEGER NOT NULL UNIQUE REFERENCES evaluation (evaluation_pk),
  title                    TEXT NOT NULL,
  severity                 TEXT NOT NULL,
  confidence               TEXT NOT NULL,
  priority_band            TEXT NOT NULL CHECK (priority_band IN ('P0', 'P1', 'P2', 'P3')),
  remediation_state        TEXT NOT NULL CHECK (remediation_state IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RISK_ACCEPTED', 'RESOLVED', 'REOPENED')),
  verification             TEXT NOT NULL CHECK (verification IN ('VERIFIED_RESOLVED', 'STILL_OPEN', 'UNABLE_TO_VERIFY', 'REOPENED', 'NEW')),
  resolving_evaluation_pk  INTEGER REFERENCES evaluation (evaluation_pk),
  first_seen_at            TIMESTAMPTZ NOT NULL,
  last_seen_at             TIMESTAMPTZ NOT NULL,
  resolved_at              TIMESTAMPTZ,
  CHECK ((remediation_state = 'RESOLVED') = (resolved_at IS NOT NULL AND resolving_evaluation_pk IS NOT NULL)),
  CHECK (last_seen_at >= first_seen_at),
  CHECK (resolved_at IS NULL OR resolved_at >= first_seen_at)
);

CREATE TABLE remediation_action (
  action_pk               INTEGER PRIMARY KEY,
  finding_pk              INTEGER NOT NULL UNIQUE REFERENCES finding (finding_pk),
  owner                   TEXT NOT NULL,
  status                  TEXT NOT NULL CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RISK_ACCEPTED')),
  action_description      TEXT NOT NULL,
  verification_condition  TEXT NOT NULL
);

CREATE TABLE timeline_event (
  event_pk                 INTEGER PRIMARY KEY,
  finding_pk               INTEGER NOT NULL REFERENCES finding (finding_pk),
  event_type               TEXT NOT NULL CHECK (event_type IN ('DETECTED', 'ACKNOWLEDGED', 'REMEDIATED', 'RECHECKED', 'VERIFIED', 'RESOLVED', 'REOPENED')),
  event_at                 TIMESTAMPTZ NOT NULL,
  actor_type               TEXT NOT NULL CHECK (actor_type IN ('SYSTEM', 'CUSTOMER', 'REVIEWER')),
  description              TEXT NOT NULL,
  supporting_evidence_ids  TEXT[] NOT NULL
);

CREATE INDEX evaluation_by_rule_resource ON evaluation (rule_id, resource_pk, evaluated_at);
CREATE INDEX evidence_by_resource ON evidence (resource_pk, observed_at);
CREATE INDEX timeline_by_finding ON timeline_event (finding_pk, event_at);

-- ------------------------------------------------------------ trust triggers
CREATE FUNCTION reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AERQON: % is append-only; % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER evidence_append_only BEFORE UPDATE OR DELETE ON evidence
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER evaluation_append_only BEFORE UPDATE OR DELETE ON evaluation
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER binding_append_only BEFORE UPDATE OR DELETE ON evidence_binding
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER timeline_append_only BEFORE UPDATE OR DELETE ON timeline_event
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();

-- Row triggers do not fire on TRUNCATE, which would erase history in one step.
CREATE TRIGGER evidence_no_truncate BEFORE TRUNCATE ON evidence
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER evaluation_no_truncate BEFORE TRUNCATE ON evaluation
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER binding_no_truncate BEFORE TRUNCATE ON evidence_binding
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER timeline_no_truncate BEFORE TRUNCATE ON timeline_event
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

-- An evaluation may only bind evidence of its own assessment and resource that
-- was observed no later than the evaluation (no cross-resource or future proof).
CREATE FUNCTION check_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM evaluation e
    JOIN evidence ev        ON ev.evidence_pk = NEW.evidence_pk
    JOIN evidence_source s  ON s.source_pk = ev.source_pk
    WHERE e.evaluation_pk = NEW.evaluation_pk
      AND ev.resource_pk = e.resource_pk
      AND s.assessment_id = e.assessment_id
      AND ev.observed_at <= e.evaluated_at
  ) THEN
    RAISE EXCEPTION 'AERQON: evidence must belong to the same assessment and resource and precede the evaluation'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER binding_matches_evaluation BEFORE INSERT ON evidence_binding
  FOR EACH ROW EXECUTE FUNCTION check_binding();

CREATE FUNCTION check_finding_proof() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  origin evaluation%ROWTYPE;
  proof  evaluation%ROWTYPE;
BEGIN
  SELECT * INTO origin FROM evaluation WHERE evaluation_pk = NEW.evaluation_pk;
  IF origin.state <> 'FAIL' THEN
    RAISE EXCEPTION 'AERQON: a finding needs a FAIL evaluation, got %', origin.state
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.remediation_state = 'RESOLVED' THEN
    SELECT * INTO proof FROM evaluation WHERE evaluation_pk = NEW.resolving_evaluation_pk;
    IF proof.state IS DISTINCT FROM 'PASS'
       OR proof.assessment_id IS DISTINCT FROM origin.assessment_id
       OR proof.rule_id IS DISTINCT FROM origin.rule_id
       OR proof.rule_version IS DISTINCT FROM origin.rule_version
       OR proof.resource_pk IS DISTINCT FROM origin.resource_pk
       OR proof.evaluated_at <= origin.evaluated_at
       OR NEW.resolved_at < proof.evaluated_at
       OR NOT EXISTS (SELECT 1 FROM evidence_binding b JOIN evidence ev ON ev.evidence_pk = b.evidence_pk
                      WHERE b.evaluation_pk = proof.evaluation_pk AND ev.observed_at > origin.evaluated_at) THEN
      RAISE EXCEPTION 'AERQON: RESOLVED needs a later PASS of the same assessment, rule, version and resource, bound to fresh evidence'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER finding_requires_proof BEFORE INSERT OR UPDATE ON finding
  FOR EACH ROW EXECUTE FUNCTION check_finding_proof();

-- ------------------------------------------------------------------- views
CREATE VIEW v_findings AS
SELECT a.workspace_name, r.plain_name AS check_name, res.resource_name, res.region,
       f.severity, f.priority_band, f.remediation_state, f.verification,
       f.first_seen_at, f.resolved_at, ra.owner
FROM finding f
JOIN evaluation e   ON e.evaluation_pk = f.evaluation_pk
JOIN assessment a   ON a.assessment_id = e.assessment_id
JOIN rule r         ON r.rule_id = e.rule_id AND r.version = e.rule_version
JOIN resource res   ON res.resource_pk = e.resource_pk
LEFT JOIN remediation_action ra ON ra.finding_pk = f.finding_pk;

CREATE VIEW v_coverage AS
SELECT a.workspace_name, e.snapshot, e.state, count(*) AS evaluations
FROM evaluation e JOIN assessment a ON a.assessment_id = e.assessment_id
GROUP BY a.workspace_name, e.snapshot, e.state;

-- Every resolved finding next to the evaluation that proves it.
CREATE VIEW v_resolution_proof AS
SELECT a.workspace_name, r.plain_name AS check_name, res.resource_name,
       before.state AS baseline_state, before.evaluated_at AS baseline_at,
       proof.state  AS recheck_state,  proof.evaluated_at  AS recheck_at,
       (SELECT count(*) FROM evidence_binding b WHERE b.evaluation_pk = proof.evaluation_pk) AS fresh_evidence_items
FROM finding f
JOIN evaluation before ON before.evaluation_pk = f.evaluation_pk
JOIN evaluation proof  ON proof.evaluation_pk = f.resolving_evaluation_pk
JOIN assessment a      ON a.assessment_id = before.assessment_id
JOIN rule r            ON r.rule_id = before.rule_id AND r.version = before.rule_version
JOIN resource res      ON res.resource_pk = before.resource_pk
WHERE f.remediation_state = 'RESOLVED';
