
import uuid
import math
import io
import requests
import pandas as pd
from datetime import datetime

from flask import Blueprint, jsonify, request
from database import get_db

api = Blueprint("api", __name__)
_REFERENCE_CACHE = None


# ---------- HEALTH CHECK ----------

@api.get("/health")
def health():
    return jsonify({
        "status": "ok",
        "service": "IntelliNanoCare backend",
        "database": "SQLite",
        "time": datetime.utcnow().isoformat(),
    })


# ---------- SCAN RESULTS ----------

@api.get("/results")
def results():
    conn = get_db()

    try:
        rows = conn.execute("""
            SELECT scan_id AS id, risk, confidence AS conf, score, insight,
                   date(created_at) AS date, glucose AS g, hemoglobin AS h,
                   cholesterol AS c, viscosity AS v, crp AS cr, flow AS f
            FROM scans
            ORDER BY id DESC
            LIMIT 50
        """).fetchall()

        return jsonify([dict(row) for row in rows])
    finally:
        conn.close()


# ---------- EXISTING PROTOTYPE ANALYSIS ----------

@api.post("/analysis")
def analysis():
    data = request.get_json(silent=True) or {}

    keys = [
        "glucose", "hemoglobin", "cholesterol",
        "viscosity", "crp", "flow"
    ]

    try:
        vals = {}

        for key in keys:
            raw = data.get(key)

            if raw is None or raw == "":
                return jsonify({
                    "error": f"Missing required measurement: {key}"
                }), 400

            value = float(raw)

            if not math.isfinite(value):
                raise ValueError

            vals[key] = value

    except (TypeError, ValueError):
        return jsonify({
            "error": "Measurements must be valid finite numbers."
        }), 400

    # Existing demonstration rules.
    # These are not a validated medical diagnostic algorithm.
    score = 0

    if vals["glucose"] > 110 or vals["glucose"] < 70:
        score += 2

    if vals["hemoglobin"] < 12:
        score += 1

    if vals["cholesterol"] > 200:
        score += 2

    if vals["viscosity"] > 4.2:
        score += 2

    if vals["crp"] > 3:
        score += 2

    if vals["flow"] < 4.2 or vals["flow"] > 6.5:
        score += 1

    risk = (
        "High" if score >= 5
        else "Moderate" if score >= 2
        else "Low"
    )

    # Retained for compatibility with the existing frontend.
    # This is a demo score, NOT model confidence or diagnostic accuracy.
    confidence = None

    scan_id = "AN-" + str(uuid.uuid4().int)[:5]

    insight = (
        "Prototype measurements did not trigger the configured rules. "
        "This does not rule out disease."
        if risk == "Low"
        else "Some prototype indicators triggered review rules. "
             "Clinical interpretation is required."
    )

    conn = get_db()

    try:
        conn.execute("""
            INSERT INTO scans (
                scan_id, risk, confidence, score, glucose, hemoglobin,
                cholesterol, viscosity, crp, flow, insight, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            scan_id,
            risk,
            0,  # Placeholder for legacy NOT NULL database column.
            score,
            vals["glucose"],
            vals["hemoglobin"],
            vals["cholesterol"],
            vals["viscosity"],
            vals["crp"],
            vals["flow"],
            insight,
            datetime.utcnow().isoformat(),
        ))

        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "id": scan_id,
        "risk": risk,
        "confidence": None,
        "score": score,
        "insight": insight,
        "notice": (
            "Prototype rule-based result; not a medical diagnosis."
        ),
    })


# ---------- LIVE TELEMETRY STORAGE ----------

@api.post("/telemetry")
def telemetry():
    data = request.get_json(silent=True) or {}

    conn = get_db()

    try:
        conn.execute("""
            INSERT INTO telemetry (
                sensor_id, signal, heart_rate, spo2, temperature,
                viscosity, flow_rate, glucose, hemoglobin, blood_ph,
                crp, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            data.get("sensor_id", "NB-01"),
            data.get("signal"),
            data.get("heart_rate"),
            data.get("spo2"),
            data.get("temperature"),
            data.get("viscosity"),
            data.get("flow_rate"),
            data.get("glucose"),
            data.get("hemoglobin"),
            data.get("blood_ph"),
            data.get("crp"),
            datetime.utcnow().isoformat(),
        ))

        conn.commit()
    finally:
        conn.close()

    return jsonify({"status": "stored"}), 201


# ---------- LATEST TELEMETRY ----------

@api.get("/telemetry/latest")
def latest_telemetry():
    conn = get_db()

    try:
        rows = conn.execute("""
            SELECT *
            FROM telemetry
            ORDER BY id DESC
            LIMIT 30
        """).fetchall()

        return jsonify([dict(row) for row in rows])
    finally:
        conn.close()


# ---------- SINGLE LATEST TELEMETRY RECORD ----------

@api.get("/telemetry/latest-one")
def latest_telemetry_one():
    conn = get_db()

    try:
        row = conn.execute("""
            SELECT *
            FROM telemetry
            ORDER BY id DESC
            LIMIT 1
        """).fetchone()

        if row is None:
            return jsonify({
                "error": "No telemetry readings are available."
            }), 404

        return jsonify({
            "data": dict(row),
            "data_source": "simulated_telemetry",
            "notice": (
                "Prototype telemetry data; not a verified "
                "clinical measurement."
            )
        })
    finally:
        conn.close()
        
# ---------- CLINICIAN PROFILE ----------

@api.get("/profile")
def profile():
    conn = get_db()

    try:
        row = conn.execute("""
            SELECT *
            FROM clinician_profile
            WHERE id = 1
        """).fetchone()

        if row is None:
            return jsonify({
                "error": "Clinician profile not found."
            }), 404

        return jsonify(dict(row))
    finally:
        conn.close()


@api.post("/profile")
def save_profile():
    data = request.get_json(silent=True) or {}

    conn = get_db()

    try:
        conn.execute("""
            UPDATE clinician_profile
            SET full_name = ?,
                role = ?,
                email = ?,
                phone = ?,
                dob = ?,
                blood_type = ?,
                known_conditions = ?,
                updated_at = ?
            WHERE id = 1
        """, (
            data.get("full_name", ""),
            data.get("role", ""),
            data.get("email", ""),
            data.get("phone", ""),
            data.get("dob", ""),
            data.get("blood_type", ""),
            data.get("known_conditions", ""),
            datetime.utcnow().isoformat(),
        ))

        conn.commit()
    finally:
        conn.close()

    return jsonify({"status": "saved"})


# ---------- INFECTION SCREENING RECORD ----------

@api.post("/infection-screening")
def infection_screening():
    data = request.get_json(silent=True) or {}

    fields = [
        "wbc",
        "neutrophils",
        "lymphocytes",
        "crp",
        "procalcitonin",
        "temperature",
        "heart_rate",
        "respiratory_rate",
        "spo2",
        "systolic_bp",
        "lactate",
    ]

    values = {}

    try:
        for field in fields:
            raw = data.get(field)

            if raw is None or raw == "":
                values[field] = None
            else:
                value = float(raw)

                if not math.isfinite(value):
                    raise ValueError

                values[field] = value

    except (TypeError, ValueError):
        return jsonify({
            "error": "Measurements must be valid finite numbers."
        }), 400

    screening_id = "INF-" + str(uuid.uuid4())[:8].upper()
    created_at = datetime.utcnow().isoformat()

    explanation = (
        "Measurements saved for prototype review. "
        "No validated infection-risk model or pathogen-identification "
        "test has been run. This record is not a diagnosis."
    )

    data_source = data.get("data_source", "manual")

    if not isinstance(data_source, str) or len(data_source) > 100:
        return jsonify({
            "error": "Invalid data_source."
        }), 400

    conn = get_db()

    try:
        conn.execute("""
            INSERT INTO infection_screenings (
                screening_id,
                sample_id,
                wbc,
                neutrophils,
                lymphocytes,
                crp,
                procalcitonin,
                temperature,
                heart_rate,
                respiratory_rate,
                spo2,
                systolic_bp,
                lactate,
                symptoms,
                risk_level,
                risk_score,
                explanation,
                data_source,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            screening_id,
            data.get("sample_id"),
            values["wbc"],
            values["neutrophils"],
            values["lymphocytes"],
            values["crp"],
            values["procalcitonin"],
            values["temperature"],
            values["heart_rate"],
            values["respiratory_rate"],
            values["spo2"],
            values["systolic_bp"],
            values["lactate"],
            data.get("symptoms", ""),
            "Not assessed",
            None,
            explanation,
            data_source,
            created_at,
        ))

        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "screening_id": screening_id,
        "status": "saved",
        "risk_level": "Not assessed",
        "risk_score": None,
        "explanation": explanation,
    }), 201


# ---------- INFECTION SCREENING HISTORY ----------

@api.get("/infection-screenings")
def infection_screening_history():
    conn = get_db()

    try:
        rows = conn.execute("""
            SELECT
                screening_id,
                sample_id,
                wbc,
                neutrophils,
                lymphocytes,
                crp,
                procalcitonin,
                temperature,
                heart_rate,
                respiratory_rate,
                spo2,
                systolic_bp,
                lactate,
                symptoms,
                risk_level,
                risk_score,
                explanation,
                data_source,
                created_at
            FROM infection_screenings
            ORDER BY id DESC
            LIMIT 50
        """).fetchall()

        return jsonify([dict(row) for row in rows])
    finally:
        conn.close()


# Public reference dataset for IntelliNanoCare
_NHANES_CACHE = None

_NHANES_BASE = (
    "https://wwwn.cdc.gov/Nchs/Data/Nhanes/"
    "Public/2021/DataFiles/"
)

_NHANES_FILES = [
    "DEMO_L.xpt",
    "CBC_L.xpt",
    "GHB_L.xpt",
    "HDL_L.xpt",
    "TCHOL_L.xpt",
    "BIOPRO_L.xpt",
    "HSCRP_L.xpt",
    "GLU_L.xpt",
]



def get_reference_data():
    global _REFERENCE_CACHE

    if _REFERENCE_CACHE is not None:
        return _REFERENCE_CACHE

    base = (
        "https://wwwn.cdc.gov/Nchs/Data/Nhanes/"
        "Public/2021/DataFiles/"
    )

    # Keep only the variables needed by IntelliNanoCare.
    files = {
        "DEMO_L.xpt": ["SEQN", "RIDAGEYR", "RIAGENDR"],
        "CBC_L.xpt": [
            "SEQN", "LBXHGB", "LBXRBCSI", "LBXWBCSI",
            "LBXPLTSI", "LBXNEPCT", "LBXLYPCT"
        ],
        "GHB_L.xpt": ["SEQN", "LBXGH"],
        "HDL_L.xpt": ["SEQN", "LBDHDD"],
        "TCHOL_L.xpt": ["SEQN", "LBXTC"],
        "BIOPRO_L.xpt": [
            "SEQN", "LBXSCR", "LBXSATSI", "LBXSASSI"
        ],
        "HSCRP_L.xpt": ["SEQN", "LBXHSCRP"],
        "GLU_L.xpt": ["SEQN", "LBXGLU"],
        "TRIGLY_L.xpt": [
        "SEQN", "LBDLDL", "LBXTLG"
],
    }

    merged = None

    for filename, wanted_columns in files.items():
        response = requests.get(base + filename, timeout=60)
        response.raise_for_status()

        df = pd.read_sas(
            io.BytesIO(response.content),
            format="xport"
        )
        df.columns = [str(c).upper() for c in df.columns]

        # Skip optional variables that are not present in a file.
        available = [
            col for col in wanted_columns if col in df.columns
        ]
        if "SEQN" not in available:
            continue

        df = df[available].copy()

        if merged is None:
            merged = df
        else:
            merged = merged.merge(
                df,
                on="SEQN",
                how="left",
                validate="one_to_one"
            )

    if merged is None:
        raise RuntimeError("No usable reference data was downloaded.")

    _REFERENCE_CACHE = merged.reset_index(drop=True)
    return _REFERENCE_CACHE



@api.get("/reference-dataset")
def reference_dataset():
    try:
        df = get_reference_data()

        if df is None or df.empty:
            return jsonify({
                "error": "No public reference data available"
            }), 404

        def get_value(row, column):
            if column not in df.columns or pd.isna(row[column]):
                return None
            return round(float(row[column]), 2)

        records = []

        for _, row in df.iterrows():
            records.append({
                "source": "CDC NHANES public reference data",
                "data_type": "REFERENCE_DATA_NOT_PATIENT_RESULTS",
                "reference_id": int(row["SEQN"]),
                "age": get_value(row, "RIDAGEYR"),
                "gender_code": get_value(row, "RIAGENDR"),
                "hemoglobin": get_value(row, "LBXHGB"),
                "rbc": get_value(row, "LBXRBCSI"),
                "wbc": get_value(row, "LBXWBCSI"),
                "platelets": get_value(row, "LBXPLTSI"),
                "neutrophils_percent": get_value(row, "LBXNEPCT"),
                "lymphocytes_percent": get_value(row, "LBXLYPCT"),
                "hba1c_percent": get_value(row, "LBXGH"),
                "glucose_mg_dl": get_value(row, "LBXGLU"),
                "total_cholesterol_mg_dl": get_value(row, "LBXTC"),
                "hdl_mg_dl": get_value(row, "LBDHDD"),
                "ldl_mg_dl": get_value(row, "LBDLDL"),
                "creatinine_mg_dl": get_value(row, "LBXSCR"),
                "alt_u_l": get_value(row, "LBXSATSI"),
                "ast_u_l": get_value(row, "LBXSASSI"),
                "hs_crp_mg_l": get_value(row, "LBXHSCRP"),
            })

        return jsonify({
            "source": "CDC NHANES public reference data",
            "data_type": "REFERENCE_DATA_NOT_PATIENT_RESULTS",
            "records": records,
            "count": len(records)
        })

    except Exception as exc:
        return jsonify({
            "error": "Could not load public reference data",
            "details": str(exc)
        }), 500
