import os
import sqlite3
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "intellinanocare.db")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()

    try:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS scans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            scan_id TEXT UNIQUE NOT NULL,
            risk TEXT NOT NULL,
            confidence REAL NOT NULL,
            score REAL NOT NULL,
            glucose REAL,
            hemoglobin REAL,
            cholesterol REAL,
            viscosity REAL,
            crp REAL,
            flow REAL,
            insight TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS telemetry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sensor_id TEXT NOT NULL,
            signal REAL,
            heart_rate REAL,
            spo2 REAL,
            temperature REAL,
            viscosity REAL,
            flow_rate REAL,
            glucose REAL,
            hemoglobin REAL,
            blood_ph REAL,
            crp REAL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS clinician_profile (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            full_name TEXT,
            role TEXT,
            email TEXT,
            phone TEXT,
            dob TEXT,
            blood_type TEXT,
            known_conditions TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS infection_screenings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            screening_id TEXT UNIQUE NOT NULL,
            sample_id TEXT,
            wbc REAL,
            neutrophils REAL,
            lymphocytes REAL,
            crp REAL,
            procalcitonin REAL,
            temperature REAL,
            heart_rate REAL,
            respiratory_rate REAL,
            spo2 REAL,
            systolic_bp REAL,
            lactate REAL,
            symptoms TEXT,
            risk_level TEXT NOT NULL,
            risk_score REAL,
            explanation TEXT,
            data_source TEXT NOT NULL DEFAULT 'manual',
            created_at TEXT NOT NULL
        );
        """)

        conn.execute("""
            INSERT OR IGNORE INTO clinician_profile
            (id, full_name, role, email, phone, dob, blood_type,
             known_conditions, updated_at)
            VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            "Dr. Ananya Rao",
            "Clinical Lead · INTELLINANOCARE Clinic Network",
            "doctor@intellinanocare.health",
            "+91 9568726578",
            "1988-04-12",
            "O+",
            "Demo environment",
            datetime.utcnow().isoformat()
        ))

        conn.commit()

    finally:
        conn.close()