"""Promote one existing account by exact email from a trusted server shell."""
import asyncio
import sys
from app.database.mongodb import mongo


async def promote(email):
    await mongo.connect()
    try:
        result = await mongo.get_db().users.update_one(
            {"email": email.strip().lower()}, {"$set": {"role": "admin"}}
        )
        if not result.matched_count:
            raise SystemExit("No account found. Register a fan first.")
        print("Admin role set. Sign in again to refresh the user interface.")
    finally:
        await mongo.close()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m scripts.promote_admin EMAIL")
    asyncio.run(promote(sys.argv[1]))
