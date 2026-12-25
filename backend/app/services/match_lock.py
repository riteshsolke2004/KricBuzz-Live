"""Serialize predictions and deliveries on the designated API writer."""
import asyncio
from functools import wraps
from inspect import signature
from weakref import WeakValueDictionary

_locks = WeakValueDictionary()


def serialized_write(fn):
    params = signature(fn)

    @wraps(fn)
    async def wrapped(*args, **kwargs):
        match_id = params.bind(*args, **kwargs).arguments["match_id"]
        lock = _locks.setdefault(match_id, asyncio.Lock())
        async with lock:
            return await fn(*args, **kwargs)

    return wrapped
