"""
ResolveIQ Backend - Main entry point.
Modular monolith with Clean Architecture.
"""
from app.api.dependencies import create_app

app = create_app()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)