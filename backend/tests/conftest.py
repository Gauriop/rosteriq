import os

# Tests use a throw-away SQLite file by default. To run them against Postgres, set TEST_DATABASE_URL explicitly
# (the tests DROP all tables, so never point it at your real Neon database).
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", "sqlite:///./test.db")
os.environ["AUTO_SEED"] = "false"