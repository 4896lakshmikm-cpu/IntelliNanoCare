from flask import Flask
from flask_cors import CORS
from database import init_db
from routes import api
from ml_routes import ml_api

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})
app.register_blueprint(api, url_prefix="/api")
app.register_blueprint(ml_api, url_prefix="/api")

@app.get("/")
def home():
    return {
        "project": "IntelliNanoCare",
        "status": "Backend running",
        "frontend": "Run Frontend/index.html with VS Code Live Server",
    }


if __name__ == "__main__":
    init_db()
    app.run(host="127.0.0.1", port=5000, debug=True)
