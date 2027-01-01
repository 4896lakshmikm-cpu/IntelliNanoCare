import os
import time
import warnings
from datetime import datetime

import requests
import pandas as pd
import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from sklearn.model_selection import train_test_split, StratifiedKFold, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report, roc_auc_score
)
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    Image, PageBreak
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(BASE_DIR, "ml_reports")
os.makedirs(OUTPUT_DIR, exist_ok=True)

API_URL = "http://127.0.0.1:5000/api/reference-dataset"
DIABETES_URL = (
    "https://wwwn.cdc.gov/Nchs/Data/Nhanes/"
    "Public/2021/DataFiles/DIQ_L.xpt"
)

FEATURES = [
    "age", "gender_code", "glucose_mg_dl", "hba1c_percent",
    "hemoglobin", "total_cholesterol_mg_dl", "hdl_mg_dl",
    "ldl_mg_dl", "hs_crp_mg_l", "creatinine_mg_dl",
    "alt_u_l", "ast_u_l", "wbc", "platelets"
]

def download_diabetes_labels():
    print("Downloading CDC NHANES diabetes questionnaire...")
    response = requests.get(DIABETES_URL, timeout=120)
    response.raise_for_status()

    from io import BytesIO
    questionnaire = pd.read_sas(BytesIO(response.content), format="xport")

    required = {"SEQN", "DIQ010"}
    if not required.issubset(questionnaire.columns):
        raise ValueError(
            "The questionnaire does not contain SEQN and DIQ010."
        )

    questionnaire = questionnaire[["SEQN", "DIQ010"]].copy()
    questionnaire["SEQN"] = pd.to_numeric(
        questionnaire["SEQN"], errors="coerce"
    )
    questionnaire["DIQ010"] = pd.to_numeric(
        questionnaire["DIQ010"], errors="coerce"
    )

    # DIQ010: 1=Yes, 2=No. Exclude borderline, refused, and unknown.
    questionnaire = questionnaire[
        questionnaire["DIQ010"].isin([1, 2])
    ].dropna(subset=["SEQN"])

    questionnaire["diabetes_reported"] = (
        questionnaire["DIQ010"] == 1
    ).astype(int)

    return questionnaire[["SEQN", "diabetes_reported"]]


def load_joined_dataset():
    print("Loading IntelliNanoCare reference data...")
    response = requests.get(API_URL, timeout=180)
    response.raise_for_status()

    records = response.json().get("records", [])
    if not records:
        raise ValueError("The reference API returned no records.")

    df = pd.DataFrame(records)

    if "reference_id" not in df.columns:
        raise ValueError("reference_id is missing from reference records.")

    df["SEQN"] = pd.to_numeric(df["reference_id"], errors="coerce")
    labels = download_diabetes_labels()

    df = df.merge(labels, on="SEQN", how="inner")
    df = df.replace([float("inf"), float("-inf")], pd.NA)
    df = df.dropna(subset=["diabetes_reported"])

    for feature in FEATURES:
        if feature not in df.columns:
            df[feature] = float("nan")
        df[feature] = pd.to_numeric(df[feature], errors="coerce")

    df = df.dropna(subset=FEATURES, how="all")
    df = df.drop_duplicates(subset=["SEQN"])

    if df["diabetes_reported"].nunique() != 2:
        raise ValueError(
            "The joined dataset does not contain both outcome classes."
        )

    print("Joined labelled records:", len(df))
    print("Reported diabetes outcome counts:")
    print(df["diabetes_reported"].value_counts().sort_index())
    return df


def make_models():
    return {
        "Logistic Regression": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("model", LogisticRegression(
                max_iter=2000, class_weight="balanced", random_state=42
            ))
        ]),
        "Decision Tree": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("model", DecisionTreeClassifier(
                class_weight="balanced", random_state=42,
                min_samples_leaf=5
            ))
        ]),
        "Random Forest": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("model", RandomForestClassifier(
                n_estimators=200, class_weight="balanced",
                random_state=42, n_jobs=-1, min_samples_leaf=2
            ))
        ])
    }


def evaluate_models(df):
    X = df[FEATURES]
    y = df["diabetes_reported"].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    results = []
    fitted = {}

    for name, model in make_models().items():
        print(f"\nTraining {name}...")
        start = time.perf_counter()
        model.fit(X_train, y_train)
        training_seconds = time.perf_counter() - start

        start = time.perf_counter()
        predictions = model.predict(X_test)
        prediction_seconds = time.perf_counter() - start

        metrics = {
            "Model": name,
            "Accuracy": accuracy_score(y_test, predictions),
            "Precision": precision_score(
                y_test, predictions, zero_division=0
            ),
            "Recall": recall_score(
                y_test, predictions, zero_division=0
            ),
            "F1 Score": f1_score(
                y_test, predictions, zero_division=0
            ),
            "Training Time (s)": training_seconds,
            "Prediction Time (s)": prediction_seconds,
        }

        try:
            probabilities = model.predict_proba(X_test)[:, 1]
            metrics["ROC-AUC"] = roc_auc_score(y_test, probabilities)
        except (AttributeError, ValueError):
            metrics["ROC-AUC"] = float("nan")

        cv_scores = cross_validate(
            model, X_train, y_train, cv=cv,
            scoring=["accuracy", "precision", "recall", "f1"],
            n_jobs=-1, error_score="raise"
        )
        metrics["CV F1 Mean"] = cv_scores["test_f1"].mean()
        metrics["CV F1 Std"] = cv_scores["test_f1"].std()

        matrix = confusion_matrix(y_test, predictions, labels=[0, 1])
        report = classification_report(
            y_test, predictions,
            labels=[0, 1],
            target_names=["No reported diabetes", "Reported diabetes"],
            zero_division=0
        )

        results.append(metrics)
        fitted[name] = {
            "model": model,
            "matrix": matrix,
            "report": report
        }

        print(pd.Series(metrics).to_string())
        print("Confusion matrix [[TN, FP], [FN, TP]]:")
        print(matrix)
        print(report)

    results_df = pd.DataFrame(results).sort_values(
        by="F1 Score", ascending=False
    )
    return results_df, fitted, X_train, X_test, y_train, y_test


def save_confusion_matrices(fitted):
    image_paths = {}
    for name, details in fitted.items():
        matrix = details["matrix"]
        fig, ax = plt.subplots(figsize=(5, 4))
        ax.imshow(matrix, interpolation="nearest")
        ax.set_title(f"{name} — Confusion Matrix")
        ax.set_xlabel("Predicted class")
        ax.set_ylabel("Actual class")
        ax.set_xticks([0, 1], ["No", "Yes"])
        ax.set_yticks([0, 1], ["No", "Yes"])

        for (i, j), value in __import__("numpy").ndenumerate(matrix):
            ax.text(j, i, str(value), ha="center", va="center")

        fig.tight_layout()
        path = os.path.join(
            OUTPUT_DIR, name.lower().replace(" ", "_") + "_confusion.png"
        )
        fig.savefig(path, dpi=150)
        plt.close(fig)
        image_paths[name] = path

    return image_paths


def create_pdf(results_df, fitted, df, image_paths):
    pdf_path = os.path.join(
        OUTPUT_DIR,
        "IntelliNanoCare_ML_Evaluation_Report.pdf"
    )

    doc = SimpleDocTemplate(
        pdf_path, pagesize=A4,
        rightMargin=36, leftMargin=36,
        topMargin=36, bottomMargin=36
    )
    styles = getSampleStyleSheet()
    story = [
        Paragraph("IntelliNanoCare", styles["Title"]),
        Paragraph("Machine Learning Evaluation Report", styles["Heading2"]),
        Spacer(1, 8),
        Paragraph(
            "Academic prototype evaluation using CDC NHANES public "
            "reference data and self-reported diabetes questionnaire status.",
            styles["BodyText"]
        ),
        Spacer(1, 12),
        Paragraph("Dataset and Methodology", styles["Heading1"]),
        Paragraph(
            f"Joined labelled records: {len(df)}. "
            f"Features: {len(FEATURES)}. "
            "An 80/20 stratified train/test split was used. "
            "Models were compared on the same held-out test records, "
            "with five-fold stratified cross-validation on training data.",
            styles["BodyText"]
        ),
        Spacer(1, 8),
        Paragraph(
            "Target: reported diabetes status in the questionnaire "
            "(Yes versus No). This is not a clinical diagnosis.",
            styles["BodyText"]
        ),
        Spacer(1, 12),
        Paragraph("Model Comparison", styles["Heading1"])
    ]

    columns = [
        "Model", "Accuracy", "Precision", "Recall", "F1 Score",
        "ROC-AUC", "CV F1 Mean", "Train sec"
    ]
    table_data = [columns]
    for _, row in results_df.iterrows():
        table_data.append([
            row["Model"],
            f'{row["Accuracy"]:.3f}',
            f'{row["Precision"]:.3f}',
            f'{row["Recall"]:.3f}',
            f'{row["F1 Score"]:.3f}',
            f'{row["ROC-AUC"]:.3f}' if pd.notna(row["ROC-AUC"]) else "N/A",
            f'{row["CV F1 Mean"]:.3f}',
            f'{row["Training Time (s)"]:.2f}'
        ])

    comparison = Table(
        table_data, repeatRows=1,
        colWidths=[1.25*inch, .60*inch, .60*inch, .55*inch,
                   .55*inch, .55*inch, .65*inch, .60*inch]
    )
    comparison.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#17365D")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
        ("FONTSIZE", (0, 0), (-1, -1), 7),
        ("ALIGN", (1, 1), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1),
         [colors.white, colors.HexColor("#EEF4FA")]),
    ]))
    story.extend([comparison, Spacer(1, 10)])

    best = results_df.iloc[0]
    story.append(Paragraph(
        f"Highest held-out F1-score: {best['Model']} "
        f"({best['F1 Score']:.3f}). This is a test-set comparison, "
        "not proof of clinical suitability.",
        styles["BodyText"]
    ))
    story.append(PageBreak())

    story.append(Paragraph("Confusion Matrices", styles["Heading1"]))
    story.append(Paragraph(
        "Rows represent actual classes; columns represent predicted "
        "classes. Class 0 = No reported diabetes; class 1 = Reported "
        "diabetes. Counts are from the held-out test set.",
        styles["BodyText"]
    ))
    story.append(Spacer(1, 10))

    for name, path in image_paths.items():
        story.append(Paragraph(name, styles["Heading2"]))
        story.append(Image(path, width=4.8*inch, height=3.8*inch))
        story.append(Spacer(1, 10))

    story.append(PageBreak())
    story.append(Paragraph("Per-Class Evaluation", styles["Heading1"]))
    for name, details in fitted.items():
        story.append(Paragraph(name, styles["Heading2"]))
        for line in details["report"].splitlines():
            if line.strip():
                story.append(Paragraph(
                    line.replace(" ", "&nbsp;"), styles["Code"]
                ))
        story.append(Spacer(1, 8))

    story.extend([
        Spacer(1, 12),
        Paragraph("Limitations", styles["Heading1"]),
        Paragraph(
            "This academic analysis uses public survey data and "
            "self-reported status. Performance may be affected by missing "
            "data, class imbalance, survey sampling, and differences between "
            "the dataset and real clinical populations. Results are not "
            "medical advice, not a validated diagnostic test, and must not "
            "be used for patient treatment decisions. No physical "
            "nano-biosensor is connected to this evaluation.",
            styles["BodyText"]
        ),
        Spacer(1, 10),
        Paragraph(
            "Generated: " + datetime.now().strftime("%Y-%m-%d %H:%M"),
            styles["Italic"]
        )
    ])

    doc.build(story)
    return pdf_path


def main():
    warnings.filterwarnings("default")
    print("IntelliNanoCare ML training started.")

    df = load_joined_dataset()
    results_df, fitted, X_train, X_test, y_train, y_test = evaluate_models(df)

    results_path = os.path.join(OUTPUT_DIR, "model_comparison.csv")
    results_df.to_csv(results_path, index=False)

    image_paths = save_confusion_matrices(fitted)

    best_name = results_df.iloc[0]["Model"]
    best_model = fitted[best_name]["model"]
    model_path = os.path.join(OUTPUT_DIR, "best_model.joblib")
    joblib.dump({
        "model": best_model,
        "features": FEATURES,
        "target": "diabetes_reported",
        "selected_model": best_name,
        "warning": "Academic reference-data model; not for diagnosis."
    }, model_path)

    pdf_path = create_pdf(results_df, fitted, df, image_paths)

    print("\n=== TRAINING COMPLETE ===")
    print("Model comparison CSV:", results_path)
    print("Saved model:", model_path)
    print("PDF report:", pdf_path)
    print("Best model by held-out F1:", best_name)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("\nTRAINING FAILED:", error)
        print("Please send me the complete error message.")
