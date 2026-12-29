SET client_min_messages = WARNING;

-- =============================================================================
-- SECTION 1 — SUPPRESSION ET CRÉATION DES 24 TABLES
-- =============================================================================

DROP TABLE IF EXISTS rule                         CASCADE;
DROP TABLE IF EXISTS staff_loan                   CASCADE;
DROP TABLE IF EXISTS patient_load                 CASCADE;
DROP TABLE IF EXISTS preference                   CASCADE;
DROP TABLE IF EXISTS absence                      CASCADE;
DROP TABLE IF EXISTS absence_type                 CASCADE;
DROP TABLE IF EXISTS shift_assignment             CASCADE;
DROP TABLE IF EXISTS shift_required_certification CASCADE;
DROP TABLE IF EXISTS shift                        CASCADE;
DROP TABLE IF EXISTS shift_type                   CASCADE;
DROP TABLE IF EXISTS staff_service_assignment     CASCADE;
DROP TABLE IF EXISTS service_status               CASCADE;
DROP TABLE IF EXISTS care_unit                    CASCADE;
DROP TABLE IF EXISTS service                      CASCADE;
DROP TABLE IF EXISTS staff_certification          CASCADE;
DROP TABLE IF EXISTS certification_dependency     CASCADE;
DROP TABLE IF EXISTS certification                CASCADE;
DROP TABLE IF EXISTS contract                     CASCADE;
DROP TABLE IF EXISTS contract_type                CASCADE;
DROP TABLE IF EXISTS staff_specialty              CASCADE;
DROP TABLE IF EXISTS specialty                    CASCADE;
DROP TABLE IF EXISTS staff_role                   CASCADE;
DROP TABLE IF EXISTS role                         CASCADE;
DROP TABLE IF EXISTS staff                        CASCADE;

-- ------------------------------------------------
-- TABLE 1 : staff
-- ------------------------------------------------
CREATE TABLE staff (
    id         SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name  VARCHAR(100) NOT NULL,
    email      VARCHAR(255) UNIQUE NOT NULL,
    phone      VARCHAR(20),
    is_active  BOOLEAN DEFAULT true,
    hire_date  DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ------------------------------------------------
-- TABLE 2 : role
-- ------------------------------------------------
CREATE TABLE role (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

-- ------------------------------------------------
-- TABLE 3 : staff_role
-- ------------------------------------------------
CREATE TABLE staff_role (
    staff_id INT REFERENCES staff(id) ON DELETE CASCADE,
    role_id  INT REFERENCES role(id)  ON DELETE CASCADE,
    PRIMARY KEY (staff_id, role_id)
);

-- ------------------------------------------------
-- TABLE 4 : specialty (Adjacency List)
-- ------------------------------------------------
CREATE TABLE specialty (
    id        SERIAL PRIMARY KEY,
    name      VARCHAR(100) NOT NULL UNIQUE,
    parent_id INT REFERENCES specialty(id)
);

-- ------------------------------------------------
-- TABLE 5 : staff_specialty
-- ------------------------------------------------
CREATE TABLE staff_specialty (
    staff_id     INT REFERENCES staff(id)     ON DELETE CASCADE,
    specialty_id INT REFERENCES specialty(id) ON DELETE CASCADE,
    PRIMARY KEY (staff_id, specialty_id)
);

-- ------------------------------------------------
-- TABLE 6 : contract_type
-- ------------------------------------------------
CREATE TABLE contract_type (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(50) NOT NULL UNIQUE,
    max_hours_per_week  INT NOT NULL CHECK (max_hours_per_week > 0),
    leave_days_per_year INT NOT NULL DEFAULT 25,
    night_shift_allowed BOOLEAN DEFAULT true
);

-- ------------------------------------------------
-- TABLE 7 : contract (end_date NULL = actif)
-- ------------------------------------------------
CREATE TABLE contract (
    id               SERIAL PRIMARY KEY,
    staff_id         INT REFERENCES staff(id)         NOT NULL,
    contract_type_id INT REFERENCES contract_type(id) NOT NULL,
    start_date       DATE NOT NULL,
    end_date         DATE,
    workload_percent INT DEFAULT 100 CHECK (workload_percent BETWEEN 1 AND 100),
    CONSTRAINT contract_dates_coherent CHECK (end_date IS NULL OR end_date > start_date)
);

-- ------------------------------------------------
-- TABLE 8 : certification
-- ------------------------------------------------
CREATE TABLE certification (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL UNIQUE
);

-- ------------------------------------------------
-- TABLE 9 : certification_dependency
-- ------------------------------------------------
CREATE TABLE certification_dependency (
    parent_cert_id   INT REFERENCES certification(id) ON DELETE CASCADE,
    required_cert_id INT REFERENCES certification(id) ON DELETE CASCADE,
    PRIMARY KEY (parent_cert_id, required_cert_id),
    CONSTRAINT no_self_dependency CHECK (parent_cert_id <> required_cert_id)
);

-- ------------------------------------------------
-- TABLE 10 : staff_certification
-- ------------------------------------------------
CREATE TABLE staff_certification (
    id               SERIAL PRIMARY KEY,
    staff_id         INT REFERENCES staff(id)         NOT NULL,
    certification_id INT REFERENCES certification(id) NOT NULL,
    obtained_date    DATE NOT NULL,
    expiration_date  DATE,
    CONSTRAINT cert_dates_coherent CHECK (
        expiration_date IS NULL OR expiration_date > obtained_date
    )
);

-- ------------------------------------------------
-- TABLE 11 : service
-- ------------------------------------------------
CREATE TABLE service (
    id                SERIAL PRIMARY KEY,
    name              VARCHAR(100) NOT NULL UNIQUE,
    manager_id        INT REFERENCES staff(id),
    bed_capacity      INT NOT NULL CHECK (bed_capacity > 0),
    criticality_level INT DEFAULT 1 CHECK (criticality_level IN (1, 2, 3))
);

-- ------------------------------------------------
-- TABLE 12 : care_unit
-- ------------------------------------------------
CREATE TABLE care_unit (
    id         SERIAL PRIMARY KEY,
    service_id INT REFERENCES service(id) NOT NULL,
    name       VARCHAR(100) NOT NULL
);

-- ------------------------------------------------
-- TABLE 13 : service_status
-- ------------------------------------------------
CREATE TABLE service_status (
    id         SERIAL PRIMARY KEY,
    service_id INT REFERENCES service(id) NOT NULL,
    status     VARCHAR(20) NOT NULL CHECK (status IN ('ouvert','ferme','sous_effectif')),
    start_date DATE NOT NULL,
    end_date   DATE,
    CONSTRAINT status_dates_coherent CHECK (end_date IS NULL OR end_date > start_date)
);

-- ------------------------------------------------
-- TABLE 14 : staff_service_assignment
-- ------------------------------------------------
CREATE TABLE staff_service_assignment (
    id         SERIAL PRIMARY KEY,
    staff_id   INT REFERENCES staff(id)   NOT NULL,
    service_id INT REFERENCES service(id) NOT NULL,
    start_date DATE NOT NULL,
    end_date   DATE,
    CONSTRAINT ssa_dates_coherent CHECK (end_date IS NULL OR end_date > start_date)
);

-- ------------------------------------------------
-- TABLE 15 : shift_type
-- ✅ CHECK >= 0 : Astreinte (0h) autorisée
-- ------------------------------------------------
CREATE TABLE shift_type (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(50) NOT NULL UNIQUE,
    duration_hours      INT NOT NULL CHECK (duration_hours >= 0),
    extra_pay_percent   INT DEFAULT 0,
    night_shift         BOOLEAN DEFAULT false,
    weekend_shift       BOOLEAN DEFAULT false,
    on_call             BOOLEAN DEFAULT false,
    rest_hours_required INT NOT NULL DEFAULT 11
);

-- ------------------------------------------------
-- TABLE 16 : shift
-- ------------------------------------------------
CREATE TABLE shift (
    id             SERIAL PRIMARY KEY,
    care_unit_id   INT REFERENCES care_unit(id)  NOT NULL,
    shift_type_id  INT REFERENCES shift_type(id) NOT NULL,
    start_datetime TIMESTAMP NOT NULL,
    end_datetime   TIMESTAMP NOT NULL,
    min_staff      INT DEFAULT 1 CHECK (min_staff >= 1),
    max_staff      INT,
    CONSTRAINT shift_dates_coherent CHECK (end_datetime > start_datetime),
    CONSTRAINT shift_staff_coherent CHECK (max_staff IS NULL OR max_staff >= min_staff)
);

-- ------------------------------------------------
-- TABLE 17 : shift_required_certification
-- ------------------------------------------------
CREATE TABLE shift_required_certification (
    shift_id         INT REFERENCES shift(id)         ON DELETE CASCADE,
    certification_id INT REFERENCES certification(id) ON DELETE CASCADE,
    PRIMARY KEY (shift_id, certification_id)
);

-- ------------------------------------------------
-- TABLE 18 : shift_assignment
-- ------------------------------------------------
CREATE TABLE shift_assignment (
    id          SERIAL PRIMARY KEY,
    shift_id    INT REFERENCES shift(id) NOT NULL,
    staff_id    INT REFERENCES staff(id) NOT NULL,
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (shift_id, staff_id)
);

-- ------------------------------------------------
-- TABLE 19 : absence_type
-- ------------------------------------------------
CREATE TABLE absence_type (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(80) NOT NULL UNIQUE,
    impacts_quota BOOLEAN DEFAULT true
);

-- ------------------------------------------------
-- TABLE 20 : absence
-- ------------------------------------------------
CREATE TABLE absence (
    id                SERIAL PRIMARY KEY,
    staff_id          INT REFERENCES staff(id)        NOT NULL,
    absence_type_id   INT REFERENCES absence_type(id) NOT NULL,
    start_date        DATE NOT NULL,
    expected_end_date DATE NOT NULL,
    actual_end_date   DATE,
    is_planned        BOOLEAN DEFAULT true,
    CONSTRAINT absence_dates_coherent CHECK (expected_end_date >= start_date)
);

-- ------------------------------------------------
-- TABLE 21 : preference
-- ------------------------------------------------
CREATE TABLE preference (
    id                 SERIAL PRIMARY KEY,
    staff_id           INT REFERENCES staff(id) NOT NULL,
    type               VARCHAR(50),
    description        TEXT,
    is_hard_constraint BOOLEAN DEFAULT false,
    start_date         DATE NOT NULL,
    end_date           DATE,
    CONSTRAINT pref_dates_coherent CHECK (end_date IS NULL OR end_date > start_date)
);

-- ------------------------------------------------
-- TABLE 22 : patient_load
-- ------------------------------------------------
CREATE TABLE patient_load (
    id             SERIAL PRIMARY KEY,
    care_unit_id   INT REFERENCES care_unit(id) NOT NULL,
    date           DATE NOT NULL,
    patient_count  INT NOT NULL CHECK (patient_count >= 0),
    occupancy_rate NUMERIC(5,2),
    UNIQUE (care_unit_id, date)
);

-- ------------------------------------------------
-- TABLE 23 : staff_loan
-- ------------------------------------------------
CREATE TABLE staff_loan (
    id              SERIAL PRIMARY KEY,
    staff_id        INT REFERENCES staff(id)   NOT NULL,
    from_service_id INT REFERENCES service(id) NOT NULL,
    to_service_id   INT REFERENCES service(id) NOT NULL,
    start_date      DATE NOT NULL,
    end_date        DATE NOT NULL,
    reason          TEXT,
    CONSTRAINT loan_dates_coherent CHECK (end_date > start_date),
    CONSTRAINT loan_diff_services  CHECK (from_service_id <> to_service_id)
);

-- ------------------------------------------------
-- TABLE 24 : rule
-- ------------------------------------------------
CREATE TABLE rule (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    description TEXT,
    rule_type   VARCHAR(50) NOT NULL,
    value       NUMERIC NOT NULL,
    unit        VARCHAR(20),
    valid_from  DATE NOT NULL,
    valid_to    DATE,
    CONSTRAINT rule_dates_coherent CHECK (valid_to IS NULL OR valid_to > valid_from)
);

-- =============================================================================
-- INDEX CIBLÉS
-- =============================================================================

CREATE INDEX idx_absence_staff_dates ON absence(staff_id, start_date, expected_end_date);
CREATE INDEX idx_shift_unit_start    ON shift(care_unit_id, start_datetime);
CREATE INDEX idx_staffcert_staff_exp ON staff_certification(staff_id, expiration_date);
CREATE INDEX idx_assignment_shift    ON shift_assignment(shift_id);
CREATE INDEX idx_assignment_staff    ON shift_assignment(staff_id);
CREATE INDEX idx_contract_staff      ON contract(staff_id, end_date);
CREATE INDEX idx_loan_staff_dates    ON staff_loan(staff_id, start_date, end_date);
CREATE INDEX idx_patload_unit_date   ON patient_load(care_unit_id, date);

-- =============================================================================
-- SECTION 2 — DONNÉES RÉALISTES (20 soignants)
-- =============================================================================

-- 2.1 Rôles
INSERT INTO role (name) VALUES
    ('Médecin'),('IDE'),('Aide-Soignant'),
    ('Sage-Femme'),('Cadre de Santé'),('Formateur');

-- 2.2 Spécialités
INSERT INTO specialty (name, parent_id) VALUES
    ('Médecine Générale',NULL),('Cardiologie',NULL),('Pédiatrie',NULL),
    ('Réanimation',NULL),('Urgences',NULL),('Gynécologie-Obstétrique',NULL);

INSERT INTO specialty (name, parent_id) VALUES
    ('Cardiologie Pédiatrique',(SELECT id FROM specialty WHERE name='Pédiatrie')),
    ('Réanimation Néonatale',  (SELECT id FROM specialty WHERE name='Pédiatrie')),
    ('Réanimation Cardiaque',  (SELECT id FROM specialty WHERE name='Cardiologie')),
    ('Urgences Pédiatriques',  (SELECT id FROM specialty WHERE name='Urgences'));

-- 2.3 Types de contrats
INSERT INTO contract_type (name, max_hours_per_week, leave_days_per_year, night_shift_allowed) VALUES
    ('CDI',35,25,true),('CDD',35,25,true),('Intérim',48,10,true),
    ('Stage',35,0,false),('Vacation',48,0,true);

-- 2.4 Certifications
INSERT INTO certification (name) VALUES
    ('AFGSU Niveau 1'),('AFGSU Niveau 2'),
    ('Réanimation Cardio-Pulmonaire (RCP)'),('Gestion Urgences Pédiatriques'),
    ('Manipulation Défibrillateur'),('Réanimation Avancée'),
    ('Transport Sanitaire Urgent (SMUR)'),('Habilitation Radiologique (PCR)'),
    ('Hygiène Hospitalière Avancée');

INSERT INTO certification_dependency (parent_cert_id, required_cert_id) VALUES
    ((SELECT id FROM certification WHERE name='AFGSU Niveau 2'),
     (SELECT id FROM certification WHERE name='AFGSU Niveau 1')),
    ((SELECT id FROM certification WHERE name='Réanimation Avancée'),
     (SELECT id FROM certification WHERE name='AFGSU Niveau 2')),
    ((SELECT id FROM certification WHERE name='Réanimation Avancée'),
     (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'));

-- 2.5 Personnel soignant
INSERT INTO staff (first_name, last_name, email, phone, is_active, hire_date) VALUES
    ('Fatima',  'El Amrani', 'f.elamrani@hospi.ma', '0661001001',true, '2015-03-01'),
    ('Youssef', 'Benali',    'y.benali@hospi.ma',   '0661001002',true, '2018-06-15'),
    ('Nadia',   'Cherkaoui', 'n.cherkaoui@hospi.ma','0661001003',true, '2017-09-01'),
    ('Karim',   'Tazi',      'k.tazi@hospi.ma',     '0661001004',true, '2020-01-10'),
    ('Hind',    'Moussaoui', 'h.moussaoui@hospi.ma','0661001005',true, '2019-04-22'),
    ('Omar',    'Alaoui',    'o.alaoui@hospi.ma',   '0661001006',true, '2016-11-05'),
    ('Samira',  'Rachidi',   's.rachidi@hospi.ma',  '0661001007',true, '2021-02-01'),
    ('Mehdi',   'Filali',    'm.filali@hospi.ma',   '0661001008',true, '2014-07-01'),
    ('Zineb',   'Lahlou',    'z.lahlou@hospi.ma',   '0661001009',true, '2022-09-15'),
    ('Rachid',  'Benhaddou', 'r.benhaddou@hospi.ma','0661001010',true, '2013-01-20'),
    ('Asmaa',   'Kettani',   'a.kettani@hospi.ma',  '0661001011',true, '2020-05-10'),
    ('Said',    'Idrissi',   's.idrissi@hospi.ma',  '0661001012',false,'2010-03-01'),
    ('Loubna',  'Zeroual',   'l.zeroual@hospi.ma',  '0661001013',true, '2023-01-15'),
    ('Amine',   'Sabir',     'a.sabir@hospi.ma',    '0661001014',true, '2019-08-01'),
    ('Houda',   'Mansouri',  'h.mansouri@hospi.ma', '0661001015',true, '2017-12-01'),
    ('Tariq',   'El Fassi',  't.elfassi@hospi.ma',  '0661001016',true, '2018-03-01'),
    ('Malika',  'Bouazza',   'm.bouazza@hospi.ma',  '0661001017',true, '2015-06-01'),
    ('Hassan',  'Raji',      'h.raji@hospi.ma',     '0661001018',true, '2021-11-01'),
    ('Nawal',   'Ezzoubeir', 'n.ezzoubeir@hospi.ma','0661001019',true, '2016-04-01'),
    ('Soufiane','Amhaouch',  's.amhaouch@hospi.ma', '0661001020',true, '2022-06-01');

-- 2.6 Rôles des soignants
INSERT INTO staff_role (staff_id, role_id) VALUES
    (1, (SELECT id FROM role WHERE name='Médecin')),
    (2, (SELECT id FROM role WHERE name='Médecin')),
    (3, (SELECT id FROM role WHERE name='IDE')),
    (4, (SELECT id FROM role WHERE name='IDE')),
    (5, (SELECT id FROM role WHERE name='IDE')),
    (6, (SELECT id FROM role WHERE name='Médecin')),
    (7, (SELECT id FROM role WHERE name='Aide-Soignant')),
    (8, (SELECT id FROM role WHERE name='Médecin')),
    (8, (SELECT id FROM role WHERE name='Cadre de Santé')),
    (9, (SELECT id FROM role WHERE name='Aide-Soignant')),
    (10,(SELECT id FROM role WHERE name='Médecin')),
    (11,(SELECT id FROM role WHERE name='Sage-Femme')),
    (12,(SELECT id FROM role WHERE name='IDE')),
    (13,(SELECT id FROM role WHERE name='IDE')),
    (14,(SELECT id FROM role WHERE name='IDE')),
    (15,(SELECT id FROM role WHERE name='Sage-Femme')),
    (16,(SELECT id FROM role WHERE name='Médecin')),
    (17,(SELECT id FROM role WHERE name='IDE')),
    (17,(SELECT id FROM role WHERE name='Formateur')),
    (18,(SELECT id FROM role WHERE name='Aide-Soignant')),
    (19,(SELECT id FROM role WHERE name='IDE')),
    (20,(SELECT id FROM role WHERE name='IDE'));

-- 2.7 Spécialités des soignants
INSERT INTO staff_specialty (staff_id, specialty_id) VALUES
    (1, (SELECT id FROM specialty WHERE name='Réanimation')),
    (1, (SELECT id FROM specialty WHERE name='Gynécologie-Obstétrique')),
    (2, (SELECT id FROM specialty WHERE name='Urgences')),
    (2, (SELECT id FROM specialty WHERE name='Urgences Pédiatriques')),
    (3, (SELECT id FROM specialty WHERE name='Urgences')),
    (6, (SELECT id FROM specialty WHERE name='Cardiologie')),
    (6, (SELECT id FROM specialty WHERE name='Réanimation Cardiaque')),
    (8, (SELECT id FROM specialty WHERE name='Réanimation')),
    (10,(SELECT id FROM specialty WHERE name='Pédiatrie')),
    (10,(SELECT id FROM specialty WHERE name='Cardiologie Pédiatrique')),
    (11,(SELECT id FROM specialty WHERE name='Gynécologie-Obstétrique')),
    (15,(SELECT id FROM specialty WHERE name='Gynécologie-Obstétrique')),
    (16,(SELECT id FROM specialty WHERE name='Cardiologie')),
    (19,(SELECT id FROM specialty WHERE name='Pédiatrie'));

-- 2.8 Contrats
INSERT INTO contract (staff_id, contract_type_id, start_date, end_date, workload_percent) VALUES
    (1, (SELECT id FROM contract_type WHERE name='CDI'),     '2015-03-01',NULL,        100),
    (2, (SELECT id FROM contract_type WHERE name='CDI'),     '2018-06-15',NULL,        100),
    (3, (SELECT id FROM contract_type WHERE name='CDI'),     '2017-09-01',NULL,         80),
    (4, (SELECT id FROM contract_type WHERE name='CDD'),     '2023-01-01','2025-12-31',100),
    (4, (SELECT id FROM contract_type WHERE name='CDI'),     '2026-01-01',NULL,        100),
    (5, (SELECT id FROM contract_type WHERE name='CDI'),     '2019-04-22',NULL,        100),
    (6, (SELECT id FROM contract_type WHERE name='CDI'),     '2016-11-05',NULL,        100),
    (7, (SELECT id FROM contract_type WHERE name='CDD'),     '2021-02-01','2024-01-31',100),
    (7, (SELECT id FROM contract_type WHERE name='CDI'),     '2024-02-01',NULL,        100),
    (8, (SELECT id FROM contract_type WHERE name='CDI'),     '2014-07-01',NULL,        100),
    (9, (SELECT id FROM contract_type WHERE name='Vacation'),'2022-09-15',NULL,         50),
    (10,(SELECT id FROM contract_type WHERE name='CDI'),     '2013-01-20',NULL,        100),
    (11,(SELECT id FROM contract_type WHERE name='CDI'),     '2020-05-10',NULL,        100),
    (12,(SELECT id FROM contract_type WHERE name='CDI'),     '2010-03-01','2023-12-31',100),
    (13,(SELECT id FROM contract_type WHERE name='Stage'),   '2023-01-15','2023-07-14',100),
    (13,(SELECT id FROM contract_type WHERE name='CDD'),     '2024-01-01',NULL,        100),
    (14,(SELECT id FROM contract_type WHERE name='CDI'),     '2019-08-01',NULL,        100),
    (15,(SELECT id FROM contract_type WHERE name='CDI'),     '2017-12-01',NULL,         80),
    (16,(SELECT id FROM contract_type WHERE name='CDI'),     '2018-03-01',NULL,        100),
    (17,(SELECT id FROM contract_type WHERE name='CDI'),     '2015-06-01',NULL,        100),
    (18,(SELECT id FROM contract_type WHERE name='Intérim'), '2021-11-01',NULL,        100),
    (19,(SELECT id FROM contract_type WHERE name='CDI'),     '2016-04-01',NULL,        100),
    (20,(SELECT id FROM contract_type WHERE name='CDI'),     '2022-06-01',NULL,        100);

-- 2.9 Certifications des soignants
INSERT INTO staff_certification (staff_id, certification_id, obtained_date, expiration_date) VALUES
    (1, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2015-06-01',NULL),
    (1, (SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2016-01-15',NULL),
    (1, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2015-06-01','2027-06-01'),
    (1, (SELECT id FROM certification WHERE name='Réanimation Avancée'),                '2017-03-01','2027-03-01'),
    (2, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2018-09-01',NULL),
    (2, (SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2019-01-01',NULL),
    (2, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2019-01-01','2026-04-30'),
    (2, (SELECT id FROM certification WHERE name='Gestion Urgences Pédiatriques'),      '2020-06-01','2026-06-01'),
    (2, (SELECT id FROM certification WHERE name='Manipulation Défibrillateur'),        '2019-01-01','2027-01-01'),
    (3, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2017-11-01',NULL),
    (3, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2018-01-01','2024-01-01'),
    (3, (SELECT id FROM certification WHERE name='Manipulation Défibrillateur'),        '2018-01-01','2026-03-15'),
    (4, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2020-03-01',NULL),
    (4, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2020-03-01','2027-03-01'),
    (4, (SELECT id FROM certification WHERE name='Manipulation Défibrillateur'),        '2020-03-01','2027-03-01'),
    (5, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2019-07-01',NULL),
    (5, (SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2020-01-01',NULL),
    (5, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2020-01-01','2027-01-01'),
    (5, (SELECT id FROM certification WHERE name='Réanimation Avancée'),                '2021-06-01','2026-06-01'),
    (6, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2016-12-01',NULL),
    (6, (SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2017-06-01',NULL),
    (6, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2017-06-01','2027-06-01'),
    (6, (SELECT id FROM certification WHERE name='Réanimation Avancée'),                '2018-01-01','2028-01-01'),
    (6, (SELECT id FROM certification WHERE name='Habilitation Radiologique (PCR)'),    '2019-03-01','2027-03-01'),
    (7, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2021-05-01',NULL),
    (7, (SELECT id FROM certification WHERE name='Manipulation Défibrillateur'),        '2021-05-01','2026-05-01'),
    (8, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2014-10-01',NULL),
    (8, (SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2015-04-01',NULL),
    (8, (SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2015-04-01','2027-04-01'),
    (8, (SELECT id FROM certification WHERE name='Réanimation Avancée'),                '2016-01-01','2028-01-01'),
    (9, (SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2022-10-01',NULL),
    (10,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2013-06-01',NULL),
    (10,(SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2014-01-01',NULL),
    (10,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2014-01-01','2027-01-01'),
    (10,(SELECT id FROM certification WHERE name='Gestion Urgences Pédiatriques'),      '2015-03-01','2027-03-01'),
    (11,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2020-08-01',NULL),
    (11,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2020-08-01','2027-08-01'),
    (14,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2019-11-01',NULL),
    (14,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2020-01-01','2027-01-01'),
    (14,(SELECT id FROM certification WHERE name='Manipulation Défibrillateur'),        '2020-01-01','2026-04-15'),
    (15,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2018-03-01',NULL),
    (15,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2018-03-01','2027-03-01'),
    (16,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2018-06-01',NULL),
    (16,(SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2019-01-01',NULL),
    (16,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2019-01-01','2026-03-20'),
    (16,(SELECT id FROM certification WHERE name='Réanimation Avancée'),                '2020-06-01','2026-04-01'),
    (17,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2015-09-01',NULL),
    (17,(SELECT id FROM certification WHERE name='AFGSU Niveau 2'),                     '2016-03-01',NULL),
    (17,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2016-03-01','2027-03-01'),
    (18,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2021-12-01',NULL),
    (19,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2016-07-01',NULL),
    (19,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2017-01-01','2027-01-01'),
    (19,(SELECT id FROM certification WHERE name='Gestion Urgences Pédiatriques'),      '2018-06-01','2027-06-01'),
    (20,(SELECT id FROM certification WHERE name='AFGSU Niveau 1'),                     '2022-09-01',NULL),
    (20,(SELECT id FROM certification WHERE name='Réanimation Cardio-Pulmonaire (RCP)'),'2023-01-01','2028-01-01');

-- 2.10 Services et unités de soins
INSERT INTO service (name, manager_id, bed_capacity, criticality_level) VALUES
    ('Urgences',         2, 40,3),('Cardiologie',      6, 30,2),
    ('Pédiatrie',       10, 25,2),('Maternité',        11, 20,2),
    ('Réanimation',      8, 15,3),('Médecine Générale', 1, 35,1);

INSERT INTO care_unit (service_id, name) VALUES
    ((SELECT id FROM service WHERE name='Urgences'),         'Urgences Adultes'),
    ((SELECT id FROM service WHERE name='Urgences'),         'Urgences Pédiatriques'),
    ((SELECT id FROM service WHERE name='Urgences'),         'SMUR'),
    ((SELECT id FROM service WHERE name='Cardiologie'),      'Soins Intensifs Cardio'),
    ((SELECT id FROM service WHERE name='Cardiologie'),      'Cardiologie Conventionnelle'),
    ((SELECT id FROM service WHERE name='Pédiatrie'),        'Pédiatrie Générale'),
    ((SELECT id FROM service WHERE name='Pédiatrie'),        'Néonatologie'),
    ((SELECT id FROM service WHERE name='Maternité'),        'Salle d''Accouchement'),
    ((SELECT id FROM service WHERE name='Maternité'),        'Suites de Couches'),
    ((SELECT id FROM service WHERE name='Réanimation'),      'Réanimation Adultes'),
    ((SELECT id FROM service WHERE name='Réanimation'),      'Soins Continus'),
    ((SELECT id FROM service WHERE name='Médecine Générale'),'Hospitalisation MG');

INSERT INTO service_status (service_id, status, start_date, end_date) VALUES
    ((SELECT id FROM service WHERE name='Urgences'),        'ouvert',       '2024-01-01',NULL),
    ((SELECT id FROM service WHERE name='Cardiologie'),     'ouvert',       '2024-01-01',NULL),
    ((SELECT id FROM service WHERE name='Pédiatrie'),       'ouvert',       '2024-01-01',NULL),
    ((SELECT id FROM service WHERE name='Maternité'),       'ouvert',       '2024-01-01',NULL),
    ((SELECT id FROM service WHERE name='Réanimation'),     'ouvert',       '2024-01-01','2025-11-30'),
    ((SELECT id FROM service WHERE name='Réanimation'),     'sous_effectif','2025-12-01','2025-12-31'),
    ((SELECT id FROM service WHERE name='Réanimation'),     'ouvert',       '2026-01-01',NULL),
    ((SELECT id FROM service WHERE name='Médecine Générale'),'ouvert',      '2024-01-01',NULL);

-- 2.11 Affectations service / soignant
INSERT INTO staff_service_assignment (staff_id, service_id, start_date, end_date) VALUES
    (1, (SELECT id FROM service WHERE name='Réanimation'),      '2015-03-01',NULL),
    (2, (SELECT id FROM service WHERE name='Urgences'),         '2018-06-15',NULL),
    (3, (SELECT id FROM service WHERE name='Urgences'),         '2017-09-01',NULL),
    (4, (SELECT id FROM service WHERE name='Urgences'),         '2020-01-10','2023-12-31'),
    (4, (SELECT id FROM service WHERE name='Réanimation'),      '2024-01-01',NULL),
    (5, (SELECT id FROM service WHERE name='Urgences'),         '2019-04-22',NULL),
    (6, (SELECT id FROM service WHERE name='Cardiologie'),      '2016-11-05',NULL),
    (7, (SELECT id FROM service WHERE name='Urgences'),         '2021-02-01','2022-12-31'),
    (7, (SELECT id FROM service WHERE name='Médecine Générale'),'2023-01-01',NULL),
    (8, (SELECT id FROM service WHERE name='Réanimation'),      '2014-07-01',NULL),
    (9, (SELECT id FROM service WHERE name='Médecine Générale'),'2022-09-15',NULL),
    (10,(SELECT id FROM service WHERE name='Pédiatrie'),        '2013-01-20',NULL),
    (11,(SELECT id FROM service WHERE name='Maternité'),        '2020-05-10',NULL),
    (12,(SELECT id FROM service WHERE name='Cardiologie'),      '2010-03-01','2023-12-31'),
    (13,(SELECT id FROM service WHERE name='Urgences'),         '2024-01-01',NULL),
    (14,(SELECT id FROM service WHERE name='Cardiologie'),      '2019-08-01',NULL),
    (15,(SELECT id FROM service WHERE name='Maternité'),        '2017-12-01',NULL),
    (16,(SELECT id FROM service WHERE name='Cardiologie'),      '2018-03-01',NULL),
    (17,(SELECT id FROM service WHERE name='Médecine Générale'),'2015-06-01',NULL),
    (18,(SELECT id FROM service WHERE name='Urgences'),         '2021-11-01',NULL),
    (19,(SELECT id FROM service WHERE name='Pédiatrie'),        '2016-04-01',NULL),
    (20,(SELECT id FROM service WHERE name='Urgences'),         '2022-06-01',NULL);

-- 2.12 Types de gardes
INSERT INTO shift_type (name, duration_hours, extra_pay_percent, night_shift, weekend_shift, on_call, rest_hours_required) VALUES
    ('Matin 7h-15h',        8,  0,false,false,false,11),
    ('Après-midi 15h-23h',  8, 15,false,false,false,11),
    ('Garde de Nuit 23h-7h',8, 35,true, false,false,12),
    ('Week-end Jour',       12, 25,false,true, false,11),
    ('Week-end Nuit',       12, 50,true, true, false,12),
    ('Astreinte',            0, 10,false,false,true,  0);

-- 2.13 Gardes (semaine du 30 mars au 5 avril 2026)
INSERT INTO shift (care_unit_id, shift_type_id, start_datetime, end_datetime, min_staff, max_staff) VALUES
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',2,4),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Après-midi 15h-23h'),  '2026-03-30 15:00','2026-03-30 23:00',2,4),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Garde de Nuit 23h-7h'),'2026-03-30 23:00','2026-03-31 07:00',2,3),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-31 07:00','2026-03-31 15:00',2,4),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Garde de Nuit 23h-7h'),'2026-03-31 23:00','2026-04-01 07:00',2,3),
    ((SELECT id FROM care_unit WHERE name='Urgences Pédiatriques'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',1,2),
    ((SELECT id FROM care_unit WHERE name='Urgences Pédiatriques'),
     (SELECT id FROM shift_type WHERE name='Garde de Nuit 23h-7h'),'2026-03-30 23:00','2026-03-31 07:00',1,2),
    ((SELECT id FROM care_unit WHERE name='SMUR'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',2,3),
    ((SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',1,2),
    ((SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio'),
     (SELECT id FROM shift_type WHERE name='Garde de Nuit 23h-7h'),'2026-03-30 23:00','2026-03-31 07:00',1,2),
    ((SELECT id FROM care_unit WHERE name='Pédiatrie Générale'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',1,3),
    ((SELECT id FROM care_unit WHERE name='Pédiatrie Générale'),
     (SELECT id FROM shift_type WHERE name='Après-midi 15h-23h'),  '2026-03-30 15:00','2026-03-30 23:00',1,2),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),
     (SELECT id FROM shift_type WHERE name='Matin 7h-15h'),        '2026-03-30 07:00','2026-03-30 15:00',2,3),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),
     (SELECT id FROM shift_type WHERE name='Garde de Nuit 23h-7h'),'2026-03-30 23:00','2026-03-31 07:00',2,3),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Week-end Jour'),        '2026-04-04 07:00','2026-04-04 19:00',2,4),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),
     (SELECT id FROM shift_type WHERE name='Week-end Nuit'),        '2026-04-04 19:00','2026-04-05 07:00',2,3);

-- Certifications requises par garde
INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Adultes')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Réanimation Cardio-Pulmonaire (RCP)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Adultes')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Manipulation Défibrillateur';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Adultes')
  AND s.start_datetime='2026-03-31 23:00' AND c.name='Réanimation Cardio-Pulmonaire (RCP)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Pédiatriques')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Réanimation Cardio-Pulmonaire (RCP)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Pédiatriques')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Gestion Urgences Pédiatriques';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='SMUR')
  AND s.start_datetime='2026-03-30 07:00' AND c.name='AFGSU Niveau 2';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='SMUR')
  AND s.start_datetime='2026-03-30 07:00' AND c.name='Transport Sanitaire Urgent (SMUR)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Réanimation Cardio-Pulmonaire (RCP)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Réanimation Avancée';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Réanimation Adultes')
  AND s.start_datetime='2026-03-30 23:00' AND c.name='Réanimation Avancée';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Adultes')
  AND s.start_datetime='2026-04-04 19:00' AND c.name='Réanimation Cardio-Pulmonaire (RCP)';

INSERT INTO shift_required_certification (shift_id, certification_id)
SELECT s.id,c.id FROM shift s CROSS JOIN certification c
WHERE s.care_unit_id=(SELECT id FROM care_unit WHERE name='Urgences Adultes')
  AND s.start_datetime='2026-04-04 19:00' AND c.name='Manipulation Défibrillateur';

-- 2.14 Affectations (planning mars 2026)
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,2  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,5  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,13 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-30 15:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,20 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-30 15:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,14 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-30 23:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,5  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-31 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,18 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Adultes'     AND s.start_datetime='2026-03-31 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,19 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Urgences Pédiatriques'AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,6  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Soins Intensifs Cardio'AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,16 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Soins Intensifs Cardio'AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,19 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Pédiatrie Générale'   AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,10 FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Pédiatrie Générale'   AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,1  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Réanimation Adultes'  AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,8  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Réanimation Adultes'  AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,4  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Réanimation Adultes'  AND s.start_datetime='2026-03-30 07:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,1  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Réanimation Adultes'  AND s.start_datetime='2026-03-30 23:00';
INSERT INTO shift_assignment (shift_id, staff_id)
SELECT s.id,5  FROM shift s JOIN care_unit cu ON cu.id=s.care_unit_id WHERE cu.name='Réanimation Adultes'  AND s.start_datetime='2026-03-30 23:00';

-- 2.15 Absences
INSERT INTO absence_type (name, impacts_quota) VALUES
    ('Congé Annuel',false),('Maladie',true),('Formation',false),
    ('Congé Maternité',false),('Congé Paternité',false),
    ('Accident du Travail',true),('Délégation Syndicale',false),('Congé Sans Solde',true);

INSERT INTO absence (staff_id, absence_type_id, start_date, expected_end_date, actual_end_date, is_planned) VALUES
    (3, (SELECT id FROM absence_type WHERE name='Congé Annuel'),       '2026-03-28','2026-04-04',NULL,        true),
    (7, (SELECT id FROM absence_type WHERE name='Maladie'),            '2026-03-25','2026-03-31',NULL,        false),
    (12,(SELECT id FROM absence_type WHERE name='Congé Maternité'),    '2023-10-01','2024-02-28','2024-02-28',true),
    (9, (SELECT id FROM absence_type WHERE name='Formation'),          '2026-04-01','2026-04-05',NULL,        true),
    (10,(SELECT id FROM absence_type WHERE name='Congé Annuel'),       '2026-04-01','2026-04-07',NULL,        true),
    (15,(SELECT id FROM absence_type WHERE name='Accident du Travail'),'2026-03-15','2026-04-15',NULL,        false),
    (18,(SELECT id FROM absence_type WHERE name='Maladie'),            '2026-03-29','2026-03-30','2026-03-30',false);

-- 2.16 Préférences
INSERT INTO preference (staff_id, type, description, is_hard_constraint, start_date, end_date) VALUES
    (3, 'REFUS_NUIT',      'Ne peut pas travailler la nuit pour raisons de santé',          true, '2025-01-01',NULL),
    (5, 'PREFERENCE_MATIN','Préfère les gardes du matin',                                  false,'2025-01-01',NULL),
    (7, 'REFUS_WEEKEND',   'Contrainte de transport le week-end',                           true, '2025-01-01','2026-06-30'),
    (9, 'PREFERENCE_NUIT', 'Disponible uniquement le soir/nuit',                           false,'2022-09-15',NULL),
    (13,'REFUS_VENDREDI',  'Contrainte religieuse — vendredi impossible',                   true, '2024-01-01',NULL),
    (19,'PREFERENCE_MATIN','Préfère les matins pour garde d''enfants',                      false,'2024-01-01',NULL),
    (20,'REFUS_NUIT',      'Étudie en parallèle — pas de nuit en semaine',                 true, '2022-06-01','2026-06-30');

-- 2.17 Charge patiente
INSERT INTO patient_load (care_unit_id, date, patient_count, occupancy_rate) VALUES
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),      '2026-03-28',20, 80.0),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),      '2026-03-29',22, 88.0),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),      '2026-03-30',24, 96.0),
    ((SELECT id FROM care_unit WHERE name='Urgences Adultes'),      '2026-03-31',23, 92.0),
    ((SELECT id FROM care_unit WHERE name='Urgences Pédiatriques'), '2026-03-30', 8, 80.0),
    ((SELECT id FROM care_unit WHERE name='Urgences Pédiatriques'), '2026-03-31', 7, 70.0),
    ((SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio'),'2026-03-28',13, 86.7),
    ((SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio'),'2026-03-29',14, 93.3),
    ((SELECT id FROM care_unit WHERE name='Soins Intensifs Cardio'),'2026-03-30',15,100.0),
    ((SELECT id FROM care_unit WHERE name='Pédiatrie Générale'),    '2026-03-30',18, 72.0),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),   '2026-03-28',12, 80.0),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),   '2026-03-29',13, 86.7),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),   '2026-03-30',14, 93.3),
    ((SELECT id FROM care_unit WHERE name='Réanimation Adultes'),   '2026-03-31',14, 93.3);

-- 2.18 Prêts inter-services
INSERT INTO staff_loan (staff_id, from_service_id, to_service_id, start_date, end_date, reason) VALUES
    (4, (SELECT id FROM service WHERE name='Urgences'),
        (SELECT id FROM service WHERE name='Réanimation'),      '2025-12-01','2025-12-31','Renfort Réanimation'),
    (17,(SELECT id FROM service WHERE name='Médecine Générale'),
        (SELECT id FROM service WHERE name='Urgences'),         '2026-02-01','2026-02-28','Remplacement congé maternité'),
    (14,(SELECT id FROM service WHERE name='Cardiologie'),
        (SELECT id FROM service WHERE name='Réanimation'),      '2026-01-15','2026-01-31','Sur-activité Réanimation'),
    (19,(SELECT id FROM service WHERE name='Pédiatrie'),
        (SELECT id FROM service WHERE name='Urgences'),         '2025-11-01','2025-11-30','Afflux saisonnier');

-- 2.19 Règles légales
INSERT INTO rule (name, description, rule_type, value, unit, valid_from, valid_to) VALUES
    ('Durée max hebdomadaire',       'Maximum heures/semaine',              'MAX_WEEKLY_HOURS',          48,'hours',  '2020-01-01',NULL),
    ('Repos minimum entre gardes',   'Repos obligatoire entre deux gardes', 'MIN_REST_HOURS',            11,'hours',  '2020-01-01',NULL),
    ('Repos après garde de nuit',    'Repos renforcé après nuit complète',  'MIN_REST_AFTER_NIGHT',      12,'hours',  '2020-01-01',NULL),
    ('Nuits consécutives maximales', 'Max de nuits consécutives',           'MAX_CONSECUTIVE_NIGHTS',    3, 'shifts', '2020-01-01',NULL),
    ('Week-ends par trimestre',      'Quota max week-ends/trimestre',        'MAX_WEEKENDS_PER_QUARTER',  4, 'shifts', '2020-01-01',NULL),
    ('Seuil sur-activité Urgences',  'Taux déclenchant sur-activité Urg',   'OVERLOAD_THRESHOLD_URGENCES',90,'percent','2020-01-01',NULL),
    ('Seuil sur-activité Réanimation','Taux déclenchant sur-activité Réa',  'OVERLOAD_THRESHOLD_REA',    80,'percent','2020-01-01',NULL),
    ('Durée légale normale',         'Durée légale sans dérogation',        'NORMAL_WEEKLY_HOURS',       35,'hours',  '2020-01-01',NULL);

-- =============================================================================
-- SECTION 3 — HÔPITAL DE DÉMONSTRATION (dates calculées à partir d'aujourd'hui)
-- 170 soignants de plus, puis 90 jours de gardes et un planning qui respecte
-- les règles : repos, heures du contrat, nuits, absences et préférences.
-- =============================================================================

SELECT setseed(0.42);   -- même tirage à chaque installation

-- 3.1 Soignants : effectif à compléter dans chaque service
CREATE TEMP TABLE nouveau ON COMMIT PRESERVE ROWS AS
WITH
femmes AS (SELECT unnest(string_to_array('Amina,Khadija,Salma,Sanaa,Imane,Leila,Naima,Siham,Hanane,Ghita,Kenza,Mariam,Rajaa,Souad,Wafae,Ikram,Btissam,Latifa,Chaimae,Dounia', ',')) AS prenom),
hommes AS (SELECT unnest(string_to_array('Mohamed,Ahmed,Hamza,Yassine,Anas,Bilal,Driss,Ilyas,Khalid,Mustapha,Nabil,Othmane,Reda,Samir,Walid,Younes,Zakaria,Adil,Brahim,Jamal', ',')) AS prenom),
noms AS (SELECT unnest(string_to_array('Bennani,Berrada,Bennis,El Idrissi,Chafik,Daoudi,Ouazzani,Fassi Fihri,Guessous,Hajji,Jabri,Kabbaj,Lamrani,Mernissi,Naciri,Ouali,Qadiri,Rahmouni,Sebti,Skalli,Tahiri,Touzani,Yacoubi,Ziani,Zerouali,Benjelloun,Bouzidi,Chraibi,El Khattabi,El Ouafi,Hilali,Kadiri,Lahbabi,Mekouar,Saadi,Slaoui,Tounsi,Wahbi,Amrani,Belghiti', ',')) AS nom),
identites AS (
    SELECT prenom, nom, femme, ROW_NUMBER() OVER (PARTITION BY femme ORDER BY md5(prenom||nom)) AS rang
    FROM (SELECT prenom, true AS femme FROM femmes UNION ALL SELECT prenom, false FROM hommes) p CROSS JOIN noms
),
places AS (
    SELECT sv.id AS service_id, n,
        CASE WHEN sv.name='Maternité'
            THEN (ARRAY['Sage-Femme','IDE','Sage-Femme','Aide-Soignant','Médecin','Sage-Femme'])[1+n%6]
            ELSE (ARRAY['IDE','Aide-Soignant','IDE','Médecin','IDE','Aide-Soignant'])[1+n%6] END AS role
    FROM (VALUES ('Urgences',50),('Cardiologie',23),('Pédiatrie',24),
                 ('Maternité',24),('Réanimation',38),('Médecine Générale',11)) AS e(nom,effectif)
    JOIN service sv ON sv.name=e.nom
    CROSS JOIN LATERAL generate_series(1,e.effectif) AS n
),
tirage AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY femme ORDER BY service_id,n) AS rang
    FROM (SELECT *, role='Sage-Femme' OR n%5<3 AS femme FROM places) p
)
SELECT 20+ROW_NUMBER() OVER (ORDER BY t.service_id,t.n) AS id, i.prenom, i.nom, t.role, t.service_id,
       CURRENT_DATE-(120+(RANDOM()*3400)::INT) AS embauche, RANDOM() AS contrat
FROM tirage t JOIN identites i USING (femme,rang);

INSERT INTO staff (id, first_name, last_name, email, phone, is_active, hire_date)
SELECT id, prenom, nom, LOWER(REPLACE(prenom||'.'||nom,' ',''))||'@hospi.ma',
       '0662'||LPAD(id::TEXT,6,'0'), true, embauche
FROM nouveau;
SELECT setval(pg_get_serial_sequence('staff','id'), (SELECT MAX(id) FROM staff));

-- 3.2 Rôles, contrats et services
INSERT INTO staff_role (staff_id, role_id)
SELECT n.id, r.id FROM nouveau n JOIN role r ON r.name=n.role;

INSERT INTO contract (staff_id, contract_type_id, start_date, end_date, workload_percent)
SELECT n.id, ct.id, n.embauche, NULL, CASE WHEN n.contrat BETWEEN 0.78 AND 0.88 THEN 80 ELSE 100 END
FROM nouveau n
JOIN contract_type ct ON ct.name=CASE WHEN n.contrat<0.88 THEN 'CDI' WHEN n.contrat<0.96 THEN 'CDD' ELSE 'Intérim' END;

INSERT INTO staff_service_assignment (staff_id, service_id, start_date, end_date)
SELECT id, service_id, embauche, NULL FROM nouveau;

-- 3.3 Certifications : presque toutes à jour, quelques-unes expirées ou à renouveler
INSERT INTO staff_certification (staff_id, certification_id, obtained_date, expiration_date)
SELECT id, certification_id, expire-1461, expire
FROM (
    SELECT n.id, c.id AS certification_id, CURRENT_DATE+(CASE
        WHEN x.hasard<0.03 THEN -3-(x.hasard*1900)::INT
        WHEN x.hasard<0.09 THEN 5+((x.hasard-0.03)*880)::INT
        ELSE 70+((x.hasard-0.09)*1350)::INT END) AS expire
    FROM nouveau n
    JOIN certification c ON c.name IN (
        CASE WHEN n.role IN ('Médecin','IDE') THEN 'AFGSU Niveau 2' ELSE 'AFGSU Niveau 1' END,
        'Réanimation Cardio-Pulmonaire (RCP)',
        CASE WHEN n.id%3=0 THEN 'Hygiène Hospitalière Avancée' END,
        CASE WHEN n.id%4=0 THEN 'Manipulation Défibrillateur' END)
    CROSS JOIN LATERAL (SELECT RANDOM() AS hasard, n.id, c.id) x
) t;

-- Les 20 premiers soignants : renouvellement de ce qui a expiré depuis 2026
UPDATE staff_certification SET expiration_date=CURRENT_DATE+200+(staff_id*37)%700
WHERE staff_id<=20 AND staff_id%7<>0 AND expiration_date<CURRENT_DATE+60;

-- 3.4 Absences
INSERT INTO absence (staff_id, absence_type_id, start_date, expected_end_date, actual_end_date, is_planned)
SELECT a.id, t.id, a.debut, a.debut+a.duree, NULL, a.motif<>'Maladie'
FROM (
    SELECT id, motif,
        CURRENT_DATE+(CASE WHEN rang<=8 THEN -(rang%4) ELSE 4+(rang*2)%78 END)::INT AS debut,
        (CASE motif WHEN 'Maladie' THEN 4+rang%5 WHEN 'Formation' THEN 1+rang%3 ELSE 6+(rang%3)*4 END)::INT AS duree
    FROM (
        SELECT id, rang, CASE WHEN rang<=4 OR rang%11=0 THEN 'Maladie' WHEN rang%6=0 THEN 'Formation' ELSE 'Congé Annuel' END AS motif
        FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY md5(id::TEXT)) AS rang FROM nouveau) r WHERE rang<=30
    ) m
) a JOIN absence_type t ON t.name=a.motif;

-- 3.5 Gardes : la veille (pour que la garde de nuit en cours existe) et 90 jours
INSERT INTO shift (care_unit_id, shift_type_id, start_datetime, end_datetime, min_staff, max_staff)
SELECT cu.id, st.id,
    d.jour+h.debut*INTERVAL '1 hour',
    d.jour+h.fin*INTERVAL '1 hour',
    CASE sv.criticality_level WHEN 3 THEN h.effectif+1 WHEN 2 THEN h.effectif ELSE GREATEST(h.effectif-1,1) END,
    CASE sv.criticality_level WHEN 3 THEN h.effectif+3 WHEN 2 THEN h.effectif+2 ELSE h.effectif+1 END
FROM generate_series(CURRENT_DATE-INTERVAL '1 day',CURRENT_DATE+INTERVAL '89 days',INTERVAL '1 day') AS d(jour)
CROSS JOIN care_unit cu
JOIN service sv ON sv.id=cu.service_id
JOIN (VALUES
    ('Matin 7h-15h',7,15,2,false),('Après-midi 15h-23h',15,23,2,false),('Garde de Nuit 23h-7h',23,31,1,false),
    ('Week-end Jour',7,19,2,true),('Week-end Nuit',19,31,1,true)
) AS h(type,debut,fin,effectif,weekend) ON h.weekend=(EXTRACT(ISODOW FROM d.jour)>5)
JOIN shift_type st ON st.name=h.type
ORDER BY d.jour,h.debut,cu.id;

-- 3.6 Planning : chaque garde est confiée aux soignants disponibles les moins chargés.
-- Environ 2 % des places restent vides, pour l'auto-planning.
CREATE TEMP TABLE agenda ON COMMIT PRESERVE ROWS AS
SELECT s.id AS staff_id, ssa.service_id,
    ct.max_hours_per_week*c.workload_percent/100.0 AS plafond, ct.night_shift_allowed AS nuit_ok,
    NULL::TIMESTAMP AS libre_a, NULL::DATE AS semaine, 0.0 AS heures_semaine, 0.0 AS heures_total,
    NULL::DATE AS derniere_nuit, 0 AS nuits_suite, 0 AS weekends
FROM staff s
JOIN staff_service_assignment ssa ON ssa.staff_id=s.id AND ssa.end_date IS NULL
JOIN contract c       ON c.staff_id=s.id AND c.end_date IS NULL
JOIN contract_type ct ON ct.id=c.contract_type_id
WHERE s.is_active;

DO $$
DECLARE
    garde    RECORD;
    choisis  INT[];
    places   INT;
BEGIN
    FOR garde IN
        SELECT sh.id, sh.start_datetime AS debut, sh.end_datetime AS fin, sh.min_staff, cu.service_id,
               sh.start_datetime::DATE AS jour, DATE_TRUNC('week',sh.start_datetime)::DATE AS lundi,
               EXTRACT(EPOCH FROM sh.end_datetime-sh.start_datetime)/3600 AS heures,
               st.night_shift AS nuit, st.weekend_shift AS weekend, st.rest_hours_required AS repos
        FROM shift sh
        JOIN care_unit cu  ON cu.id=sh.care_unit_id
        JOIN shift_type st ON st.id=sh.shift_type_id
        WHERE sh.start_datetime>=CURRENT_DATE-1
        ORDER BY sh.start_datetime,sh.id
    LOOP
        SELECT COUNT(*) INTO places FROM generate_series(1,garde.min_staff) WHERE RANDOM()>=0.02;

        SELECT ARRAY_AGG(staff_id) INTO choisis FROM (
            SELECT a.staff_id FROM agenda a
            WHERE a.service_id=garde.service_id
              AND (a.libre_a IS NULL OR a.libre_a<=garde.debut)
              AND garde.heures+CASE WHEN a.semaine=garde.lundi THEN a.heures_semaine ELSE 0 END<=a.plafond
              AND NOT (garde.nuit AND (NOT a.nuit_ok OR (a.derniere_nuit=garde.jour-1 AND a.nuits_suite>=3)))
              AND NOT EXISTS (
                  SELECT 1 FROM absence ab WHERE ab.staff_id=a.staff_id
                  AND garde.jour BETWEEN ab.start_date AND COALESCE(ab.actual_end_date,ab.expected_end_date))
              AND NOT EXISTS (
                  SELECT 1 FROM preference p WHERE p.staff_id=a.staff_id AND p.is_hard_constraint
                  AND garde.jour>=p.start_date AND (p.end_date IS NULL OR garde.jour<=p.end_date)
                  AND ((p.type='REFUS_NUIT' AND garde.nuit) OR (p.type='REFUS_WEEKEND' AND garde.weekend)
                       OR (p.type='REFUS_VENDREDI' AND EXTRACT(ISODOW FROM garde.jour)=5)))
            ORDER BY CASE WHEN garde.weekend THEN a.weekends ELSE 0 END,
                     NOT (garde.nuit AND a.derniere_nuit=garde.jour-1),   -- les nuits se suivent
                     CASE WHEN a.semaine=garde.lundi THEN a.heures_semaine ELSE 0 END,
                     a.heures_total, RANDOM()
            LIMIT places
        ) t;

        INSERT INTO shift_assignment (shift_id, staff_id) SELECT garde.id, UNNEST(choisis);

        UPDATE agenda SET
            libre_a=garde.fin+garde.repos*INTERVAL '1 hour',
            heures_semaine=garde.heures+CASE WHEN semaine=garde.lundi THEN heures_semaine ELSE 0 END,
            semaine=garde.lundi,
            heures_total=heures_total+garde.heures,
            weekends=weekends+garde.weekend::INT,
            nuits_suite=CASE WHEN NOT garde.nuit THEN 0 WHEN derniere_nuit=garde.jour-1 THEN nuits_suite+1 ELSE 1 END,
            derniere_nuit=CASE WHEN garde.nuit THEN garde.jour END
        WHERE staff_id=ANY(choisis);
    END LOOP;
END $$;

DROP TABLE agenda;

-- 3.7 Charge patiente (30 jours passés, 60 à venir)
INSERT INTO patient_load (care_unit_id, date, patient_count, occupancy_rate)
SELECT unite, jour, patients, ROUND(LEAST(100,patients*nb_unites*100.0/bed_capacity),1)
FROM (
    SELECT cu.id AS unite, d.jour::DATE AS jour, sv.bed_capacity, u.nb_unites,
        GREATEST(1,ROUND(sv.bed_capacity/u.nb_unites::NUMERIC*(
            0.60+0.20*SIN(EXTRACT(DOY FROM d.jour)*0.1+cu.id)
            +CASE WHEN sv.name='Urgences' AND EXTRACT(ISODOW FROM d.jour)>5 THEN 0.15 ELSE 0 END
            +0.10*(2*RANDOM()-1))::NUMERIC))::INT AS patients
    FROM generate_series(CURRENT_DATE-INTERVAL '30 days',CURRENT_DATE+INTERVAL '59 days',INTERVAL '1 day') AS d(jour)
    CROSS JOIN care_unit cu
    JOIN service sv ON sv.id=cu.service_id
    JOIN (SELECT service_id,COUNT(*) AS nb_unites FROM care_unit GROUP BY service_id) u ON u.service_id=cu.service_id
) t
ON CONFLICT (care_unit_id,date) DO NOTHING;

-- 3.8 Prêts inter-services des trois derniers mois
INSERT INTO staff_loan (staff_id, from_service_id, to_service_id, start_date, end_date, reason)
SELECT n.id, n.service_id, sv.id,
    CURRENT_DATE-(m.mois*30+n.id%20)::INT,
    CURRENT_DATE-(m.mois*30+n.id%20)::INT+7+(n.id%14)::INT,
    'Renfort ponctuel'
FROM nouveau n
CROSS JOIN generate_series(1,3) AS m(mois)
JOIN service sv ON sv.id=1+(n.id+m.mois)%6 AND sv.id<>n.service_id
WHERE n.id%15=0;

DROP TABLE nouveau;

ANALYZE staff; ANALYZE staff_certification; ANALYZE shift;
ANALYZE shift_assignment; ANALYZE absence; ANALYZE contract;
ANALYZE patient_load; ANALYZE staff_loan; ANALYZE staff_service_assignment;


SELECT table_name, lignes FROM (
    SELECT 'staff'              AS table_name,COUNT(*) AS lignes FROM staff         UNION ALL
    SELECT 'contract',                         COUNT(*) FROM contract                UNION ALL
    SELECT 'staff_certification',              COUNT(*) FROM staff_certification     UNION ALL
    SELECT 'shift',                            COUNT(*) FROM shift                   UNION ALL
    SELECT 'shift_assignment',                 COUNT(*) FROM shift_assignment        UNION ALL
    SELECT 'absence',                          COUNT(*) FROM absence                 UNION ALL
    SELECT 'patient_load',                     COUNT(*) FROM patient_load            UNION ALL
    SELECT 'staff_loan',                       COUNT(*) FROM staff_loan              UNION ALL
    SELECT 'care_unit',                        COUNT(*) FROM care_unit               UNION ALL
    SELECT 'service',                          COUNT(*) FROM service                 UNION ALL
    SELECT 'rule',                             COUNT(*) FROM rule
) t ORDER BY lignes DESC;

-- =============================================================================
-- SECTION 4 — REQUÊTES Q-01 À Q-07
-- =============================================================================

-- ============================================================
-- Q-01 : Soignants disponibles pour une garde donnée
-- ============================================================
WITH
garde_cible AS (
    SELECT s.id AS shift_id,
           CAST(s.start_datetime AS DATE) AS shift_date,
           src.certification_id
    FROM shift s
    JOIN shift_required_certification src ON src.shift_id=s.id
    JOIN care_unit cu ON cu.id=s.care_unit_id
    WHERE cu.name='Réanimation Adultes'
      AND s.start_datetime='2026-03-30 23:00'
),
nb_certif_requises AS (
    SELECT COUNT(DISTINCT certification_id) AS nb FROM garde_cible
),
soignants_qualifies AS (
    SELECT sc.staff_id
    FROM staff_certification sc
    JOIN garde_cible gc ON gc.certification_id=sc.certification_id
    WHERE (sc.expiration_date IS NULL OR sc.expiration_date>gc.shift_date)
      AND sc.obtained_date<=gc.shift_date
    GROUP BY sc.staff_id
    HAVING COUNT(DISTINCT sc.certification_id)=(SELECT nb FROM nb_certif_requises)
),
soignants_absents AS (
    SELECT DISTINCT a.staff_id FROM absence a
    JOIN garde_cible gc ON (
        a.start_date<=gc.shift_date
        AND COALESCE(a.actual_end_date,a.expected_end_date)>=gc.shift_date
    )
)
SELECT st.id,
       st.first_name||' '||st.last_name AS nom_complet,
       r.name AS role, ct.name AS contrat,
       c.workload_percent AS pct_temps
FROM soignants_qualifies sq
JOIN staff st         ON st.id=sq.staff_id
JOIN staff_role sr    ON sr.staff_id=st.id
JOIN role r           ON r.id=sr.role_id
JOIN contract c       ON c.staff_id=st.id AND c.end_date IS NULL
JOIN contract_type ct ON ct.id=c.contract_type_id
WHERE st.is_active=true
  AND st.id NOT IN (SELECT staff_id FROM soignants_absents)
ORDER BY st.last_name;

-- ============================================================
-- Q-02 : Heures effectives travaillées sur une période
-- ============================================================
WITH
regle_max AS (
    SELECT value AS max_h FROM rule
    WHERE rule_type='MAX_WEEKLY_HOURS'
      AND valid_from<=CURRENT_DATE
      AND (valid_to IS NULL OR valid_to>=CURRENT_DATE)
    ORDER BY valid_from DESC LIMIT 1
),
heures_brutes AS (
    SELECT sa.staff_id,
           SUM(EXTRACT(EPOCH FROM (sh.end_datetime-sh.start_datetime))/3600.0) AS heures_totales
    FROM shift_assignment sa
    JOIN shift sh ON sh.id=sa.shift_id
    WHERE CAST(sh.start_datetime AS DATE) BETWEEN DATE '2026-03-01' AND DATE '2026-03-31'
    GROUP BY sa.staff_id
)
SELECT st.first_name||' '||st.last_name AS nom_complet,
       r.name AS role, ct.name AS contrat,
       c.workload_percent AS pct_temps,
       ROUND(hb.heures_totales::NUMERIC,1) AS heures_brutes,
       ROUND((hb.heures_totales*c.workload_percent/100.0)::NUMERIC,1) AS heures_effectives,
       ROUND(((DATE '2026-03-31'-DATE '2026-03-01'+1)/7.0*rm.max_h*c.workload_percent/100.0)::NUMERIC,1) AS plafond_legal,
       CASE WHEN hb.heures_totales*c.workload_percent/100.0>
                 (DATE '2026-03-31'-DATE '2026-03-01'+1)/7.0*rm.max_h*c.workload_percent/100.0
            THEN '⚠️ DÉPASSEMENT' ELSE 'OK' END AS statut
FROM heures_brutes hb
JOIN staff st         ON st.id=hb.staff_id
JOIN staff_role sr    ON sr.staff_id=st.id
JOIN role r           ON r.id=sr.role_id
JOIN contract c       ON c.staff_id=st.id AND c.end_date IS NULL
JOIN contract_type ct ON ct.id=c.contract_type_id
CROSS JOIN regle_max rm
WHERE st.is_active=true
ORDER BY heures_brutes DESC;

-- ============================================================
-- Q-03 : Couverture des gardes sur les 7 prochains jours
-- ============================================================
SELECT
    sv.name                                    AS service,
    cu.name                                    AS unite,
    sh.start_datetime,
    sh.end_datetime,
    sht.name                                   AS type_garde,
    sh.min_staff                               AS requis,
    COUNT(sa.id)                               AS affectes,
    GREATEST(sh.min_staff-COUNT(sa.id),0)      AS manque,
    CASE
        WHEN COUNT(sa.id)>=sh.min_staff THEN '✅ Couvert'
        WHEN COUNT(sa.id)=0             THEN '🔴 Vide'
        ELSE                                 '🟡 Incomplet'
    END                                        AS statut
FROM shift sh
JOIN care_unit cu      ON cu.id=sh.care_unit_id
JOIN service sv        ON sv.id=cu.service_id
JOIN shift_type sht    ON sht.id=sh.shift_type_id
LEFT JOIN shift_assignment sa ON sa.shift_id=sh.id
WHERE sv.name='Urgences'
  AND CAST(sh.start_datetime AS DATE)
      BETWEEN CURRENT_DATE AND CURRENT_DATE+INTERVAL '7 days'
GROUP BY sh.id,sv.name,cu.name,sh.start_datetime,sh.end_datetime,sht.name,sh.min_staff
ORDER BY sh.start_datetime,cu.name;

-- ============================================================
-- Q-04 : Équité de charge par grade et service sur un mois
-- 
-- ============================================================
WITH
stats_individuelles AS (
    SELECT sa.staff_id,
           COUNT(sa.id)                                        AS nb_gardes,
           SUM(CASE WHEN sht.night_shift   THEN 1 ELSE 0 END) AS nb_nuits,
           SUM(CASE WHEN sht.weekend_shift THEN 1 ELSE 0 END) AS nb_weekends
    FROM shift_assignment sa
    JOIN shift sh       ON sh.id=sa.shift_id
    JOIN shift_type sht ON sht.id=sh.shift_type_id
    WHERE EXTRACT(YEAR  FROM sh.start_datetime)=2026
      AND EXTRACT(MONTH FROM sh.start_datetime)=3
    GROUP BY sa.staff_id
)
SELECT sv.name AS service, r.name AS grade,
       COUNT(DISTINCT si.staff_id)                AS nb_soignants,
       ROUND(AVG(si.nb_gardes)::NUMERIC,2)        AS moy_gardes,
       ROUND(STDDEV(si.nb_gardes)::NUMERIC,2)     AS ecart_type_gardes,
       MIN(si.nb_gardes)                          AS min_gardes,
       MAX(si.nb_gardes)                          AS max_gardes,
       ROUND(AVG(si.nb_nuits)::NUMERIC,2)         AS moy_nuits,
       ROUND(STDDEV(si.nb_nuits)::NUMERIC,2)      AS ecart_type_nuits,
       ROUND(AVG(si.nb_weekends)::NUMERIC,2)      AS moy_weekends
FROM stats_individuelles si
JOIN staff st                    ON st.id=si.staff_id
JOIN staff_role sr               ON sr.staff_id=st.id
JOIN role r                      ON r.id=sr.role_id
JOIN staff_service_assignment ssa ON ssa.staff_id=st.id AND ssa.end_date IS NULL
JOIN service sv                  ON sv.id=ssa.service_id
GROUP BY sv.name,r.name
ORDER BY sv.name,r.name;

-- ============================================================
-- Q-05 : Certifications expirant dans les 30 prochains jours

-- ============================================================
SELECT DISTINCT
    st.first_name||' '||st.last_name AS nom_complet,
    r.name                           AS role,
    cert.name                        AS certification,
    sc.expiration_date,
    (sc.expiration_date-CURRENT_DATE) AS jours_restants,
    sv.name                          AS service_actuel
FROM staff_certification sc
JOIN certification cert ON cert.id=sc.certification_id
JOIN staff st           ON st.id=sc.staff_id
JOIN staff_role sr      ON sr.staff_id=st.id
JOIN role r             ON r.id=sr.role_id
JOIN staff_service_assignment ssa ON ssa.staff_id=st.id AND ssa.end_date IS NULL
JOIN service sv         ON sv.id=ssa.service_id
WHERE st.is_active=true
  AND sc.expiration_date IS NOT NULL
  AND sc.expiration_date BETWEEN CURRENT_DATE AND CURRENT_DATE+INTERVAL '30 days'
ORDER BY sc.expiration_date, nom_complet;

-- ============================================================
-- Q-06 : Jours de sur-activité et affectations actives
-- ============================================================
WITH
seuils AS (
    SELECT
        CASE rule_type
            WHEN 'OVERLOAD_THRESHOLD_URGENCES' THEN (SELECT id FROM service WHERE name='Urgences')
            WHEN 'OVERLOAD_THRESHOLD_REA'      THEN (SELECT id FROM service WHERE name='Réanimation')
        END AS service_id,
        value AS seuil_pct
    FROM rule
    WHERE rule_type IN ('OVERLOAD_THRESHOLD_URGENCES','OVERLOAD_THRESHOLD_REA')
      AND valid_from<=CURRENT_DATE
      AND (valid_to IS NULL OR valid_to>=CURRENT_DATE)
),
jours_sur_activite AS (
    SELECT pl.care_unit_id,cu.service_id,pl.date,
           pl.patient_count,pl.occupancy_rate,s.seuil_pct
    FROM patient_load pl
    JOIN care_unit cu ON cu.id=pl.care_unit_id
    JOIN seuils s     ON s.service_id=cu.service_id
    WHERE pl.occupancy_rate>s.seuil_pct
)
SELECT sv.name AS service, cu.name AS unite,
       jsa.date AS date_suractivite,
       jsa.patient_count, jsa.occupancy_rate AS taux_pct, jsa.seuil_pct AS seuil,
       st.first_name||' '||st.last_name AS soignant,
       r.name AS grade, sh.start_datetime, sht.name AS type_garde
FROM jours_sur_activite jsa
JOIN care_unit cu    ON cu.id=jsa.care_unit_id
JOIN service sv      ON sv.id=cu.service_id
JOIN shift sh        ON sh.care_unit_id=jsa.care_unit_id
    AND CAST(sh.start_datetime AS DATE)=jsa.date
JOIN shift_assignment sa ON sa.shift_id=sh.id
JOIN staff st            ON st.id=sa.staff_id
JOIN staff_role sr       ON sr.staff_id=st.id
JOIN role r              ON r.id=sr.role_id
JOIN shift_type sht      ON sht.id=sh.shift_type_id
ORDER BY jsa.date,sv.name,sh.start_datetime;

-- ============================================================
-- Q-07 : Historique des prêts inter-services d'un soignant
-- Paramètre : changer staff_id=4 pour un autre soignant
-- ============================================================
WITH
prets AS (
    SELECT sl.id AS pret_id,sl.staff_id,
           sl.from_service_id,sl.to_service_id,
           sl.start_date,sl.end_date,sl.reason,
           GREATEST(sl.start_date,DATE '2025-01-01') AS debut_effectif,
           LEAST(sl.end_date,DATE '2026-03-31')      AS fin_effective,
           (LEAST(sl.end_date,DATE '2026-03-31')
            -GREATEST(sl.start_date,DATE '2025-01-01')+1) AS nb_jours
    FROM staff_loan sl
    WHERE sl.staff_id=4
      AND sl.start_date<=DATE '2026-03-31'
      AND sl.end_date  >=DATE '2025-01-01'
),
heures_hors_service AS (
    SELECT pr.pret_id,
           ROUND(SUM(EXTRACT(EPOCH FROM (sh.end_datetime-sh.start_datetime))/3600.0)::NUMERIC,1) AS heures
    FROM prets pr
    JOIN shift_assignment sa ON sa.staff_id=pr.staff_id
    JOIN shift sh            ON sh.id=sa.shift_id
    JOIN care_unit cu        ON cu.id=sh.care_unit_id AND cu.service_id=pr.to_service_id
    WHERE CAST(sh.start_datetime AS DATE) BETWEEN pr.debut_effectif AND pr.fin_effective
    GROUP BY pr.pret_id
)
SELECT st.first_name||' '||st.last_name AS soignant,
       sv_from.name AS service_origine,
       sv_to.name   AS service_accueil,
       pr.start_date,pr.end_date,
       pr.nb_jours  AS jours_dans_periode,
       pr.reason    AS motif,
       COALESCE(hhs.heures,0) AS heures_hors_service
FROM prets pr
JOIN staff st        ON st.id=pr.staff_id
JOIN service sv_from ON sv_from.id=pr.from_service_id
JOIN service sv_to   ON sv_to.id  =pr.to_service_id
LEFT JOIN heures_hors_service hhs ON hhs.pret_id=pr.pret_id
ORDER BY pr.start_date;
