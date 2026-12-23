import logging
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.core.config import get_settings
from app.database.indexes import ensure_indexes

logger = logging.getLogger("cricketlive.db")


class MongoManager:
    client: Optional[AsyncIOMotorClient] = None
    db: Optional[AsyncIOMotorDatabase] = None

    async def connect(self, uri: Optional[str] = None, db_name: Optional[str] = None) -> None:
        settings = get_settings()
        target_uri = uri or settings.mongodb_uri
        target_db = db_name or settings.mongodb_db
        logger.info("Connecting to MongoDB database '%s'", target_db)
        self.client = AsyncIOMotorClient(
            target_uri,
            serverSelectionTimeoutMS=5000,
            tz_aware=True,
        )
        self.db = self.client[target_db]
        # Verify connectivity early
        await self.client.admin.command("ping")
        await ensure_indexes(self.db)
        logger.info("MongoDB connected and indexes ensured.")

    async def close(self) -> None:
        if self.client is not None:
            self.client.close()
            self.client = None
            self.db = None
            logger.info("MongoDB connection closed.")

    def get_db(self) -> AsyncIOMotorDatabase:
        if self.db is None:
            raise RuntimeError("Database is not initialized. Ensure MongoManager.connect() has run.")
        return self.db


mongo = MongoManager()


def get_database() -> AsyncIOMotorDatabase:
    return mongo.get_db()
