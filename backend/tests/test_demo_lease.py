"""
Unit test verifying MongoDB atomic distributed leader lease for demo_simulator.py
so two simultaneous API instances never race on the same `demo` match.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from app.services.demo_simulator import (
    DEMO_LEADER_LOCK_ID,
    release_demo_lease,
    try_acquire_demo_lease,
)


class _FakeLocks:
    def __init__(self):
        self.doc = None

    async def find_one_and_update(self, query, update, upsert=False, return_document=None):
        now = datetime.now(timezone.utc)
        if self.doc is None:
            if not upsert:
                return None
            self.doc = {"_id": query["_id"], **update["$set"]}
            return dict(self.doc)
        cond_owner = self.doc.get("owner") == query["$or"][0]["owner"]
        cond_expired = self.doc.get("leaseUntil") < now
        if cond_owner or cond_expired:
            self.doc = {"_id": query["_id"], **update["$set"]}
            return dict(self.doc)
        if upsert:
            raise DuplicateKeyError("E11000 duplicate key error on _id")
        return None

    async def delete_one(self, query):
        if self.doc and self.doc.get("_id") == query.get("_id") and self.doc.get("owner") == query.get("owner"):
            self.doc = None


class _FakeDB:
    def __init__(self):
        self.locks = _FakeLocks()


def test_demo_leader_lease_prevents_dual_writers():
    async def _run():
        db = _FakeDB()
        # Instance A acquires lease
        assert await try_acquire_demo_lease(db, "instance-A") is True
        # Instance B is blocked while A's lease is active
        assert await try_acquire_demo_lease(db, "instance-B") is False
        # Instance A renews its own lease smoothly
        assert await try_acquire_demo_lease(db, "instance-A") is True
        # Releasing by non-owner B does nothing
        await release_demo_lease(db, "instance-B")
        assert await try_acquire_demo_lease(db, "instance-B") is False
        # Releasing by owner A frees lease immediately for B
        await release_demo_lease(db, "instance-A")
        assert await try_acquire_demo_lease(db, "instance-B") is True
        # Expired lease allows A to take over
        db.locks.doc["leaseUntil"] = datetime.now(timezone.utc) - timedelta(seconds=1)
        assert await try_acquire_demo_lease(db, "instance-A") is True
        assert db.locks.doc["_id"] == DEMO_LEADER_LOCK_ID

    asyncio.run(_run())
