import os
import joblib
import pandas as pd

from flask import Blueprint, jsonify, request

ml_api = Blueprint("ml_api", __name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(
    BASE_DIR, "ml_reports", "best_model.joblib"
)

FEATURES = [
    "age",
    "gender_code",
    "glucose_mg_dl",
    "hba1c_percent",
    "hemoglobin",
    "total_cholesterol_mg_dl",
    "hdl_mg_dl",
    "ldl_mg_dl",
    "hs_crp_mg_l",
    "creatinine_mg_dl",
    "alt_u_l",
    "ast_u_l",
    "wbc",
    "platelets",
]

def load_saved_model():
    if not os.path.isfile(MODEL_PATH):
        raise FileNotFoundError(
            "Trained model not found. Run train_models.py first."
        )

    saved = joblib.load(MODEL_PATH)

    if saved.get("features") != FEATURES:
        raise ValueError(
            "Saved model feature list does not match the API."
        )

    return saved


@ml_api.get("/ml-status")
def ml_status():
    try:
        saved = load_saved_model()
        return jsonify({
            "status": "ready",
            "model": saved["selected_model"],
            "features_required": FEATURES,
            "target": saved["target"],
            "notice": (
                "Academic research model using public survey data. "
                "Not a diagnostic tool."
            )
        })
    except Exception as error:
        return jsonify({
            "status": "not_ready",
            "error": str(error)
        }), 503


@ml_api.post("/ml-prediction")
def ml_prediction():
    try:
        payload = request.get_json(silent=True)

        if not isinstance(payload, dict):
            return jsonify({
                "error": "Send a JSON object containing biomarker fields."
            }), 400

        values = {}
        for feature in FEATURES:
            value = payload.get(feature)

            if value is None or value == "":
                values[feature] = float("nan")
                continue

            try:
                values[feature] = float(value)
            except (TypeError, ValueError):
                return jsonify({
                    "error": f"{feature} must be a number or null."
                }), 400

            if not pd.notna(values[feature]):
                values[feature] = float("nan")

        if all(pd.isna(value) for value in values.values()):
            return jsonify({
                "error": "Provide at least one numeric feature."
            }), 400

        saved = load_saved_model()
        model = saved["model"]
        input_df = pd.DataFrame([values], columns=FEATURES)

        prediction = int(model.predict(input_df)[0])

        probabilities = model.predict_proba(input_df)[0]
        classes = list(model.classes_)
        positive_index = classes.index(1)
        probability = float(probabilities[positive_index])

        return jsonify({
            "status": "success",
            "model": saved["selected_model"],
            "target": "reported_diabetes_status",
            "predicted_class": prediction,
            "predicted_label": (
                "Reported diabetes class"
                if prediction == 1
                else "No reported diabetes class"
            ),
            "model_probability": round(probability, 4),
            "notice": (
                "Experimental prediction based on public survey data. "
                "This probability is not a patient's clinical risk, "
                "a diagnosis, or a validated sensor result."
            )
        })

    except FileNotFoundError as error:
        return jsonify({"error": str(error)}), 503
    except Exception:
        return jsonify({
            "error": (
                "Prediction could not be completed. "
                "Check the backend terminal for details."
            )
        }), 500
