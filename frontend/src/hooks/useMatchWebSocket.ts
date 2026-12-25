import { useEffect, useRef, useState } from 'react';
import { getWebSocketBaseUrl } from '../services/api';
import type {
  BallRecord,
  ChatMessage,
  CommentaryItem,
  InningsHighlight,
  MatchSummary,
  Scorecard,
} from '../types';

export type WsConnectionStatus = 'CONNECTING' | 'REPLAYING' | 'LIVE' | 'RECONNECTING' | 'OFFLINE';

export interface BallWsPayload {
  ball: BallRecord;
  scorecard: Scorecard | null;
  overCompleted?: boolean;
  predictionsScored?: { innings: number; overNumber: number; actualRuns: number; scoredCount: number } | null;
}

interface UseMatchWebSocketOptions {
  matchId: string | undefined;
  initialSequence?: number;
  enabled?: boolean;
  onBall?: (payload: BallWsPayload, replayed: boolean) => void;
  onCommentary?: (item: CommentaryItem) => void;
  onChat?: (msg: ChatMessage) => void;
  onMatchStatus?: (summary: MatchSummary, scorecard?: Scorecard) => void;
  onPredictionScored?: (data: { innings: number; overNumber: number; actualRuns: number; scoredCount: number }) => void;
  onInningsSummary?: (summary: InningsHighlight) => void;
}

/**
 * Standard WebSocket hook implementing strict sequence ordering, client-side
 * deduplication, heartbeat ping/pong, and automatic reconnect replay via
 * `/ws?matchId=<matchId>&since=<lastSequenceNumber>`.
 */
export function useMatchWebSocket({
  matchId,
  initialSequence = 0,
  enabled = true,
  onBall,
  onCommentary,
  onChat,
  onMatchStatus,
  onPredictionScored,
  onInningsSummary,
}: UseMatchWebSocketOptions) {
  const [status, setStatus] = useState<WsConnectionStatus>('CONNECTING');
  const [lastSequence, setLastSequence] = useState<number>(initialSequence);
  const [replayedCount, setReplayedCount] = useState<number>(0);

  const lastSeqRef = useRef<number>(initialSequence);
  const room = useRef(matchId);
  const callbacksRef = useRef({ onBall, onCommentary, onChat, onMatchStatus, onPredictionScored, onInningsSummary });
  callbacksRef.current = { onBall, onCommentary, onChat, onMatchStatus, onPredictionScored, onInningsSummary };

  useEffect(() => {
    if (room.current !== matchId || initialSequence > lastSeqRef.current) {
      room.current = matchId;
      lastSeqRef.current = initialSequence;
      setLastSequence(initialSequence);
    }
  }, [initialSequence, matchId]);

  useEffect(() => {
    if (!matchId || !enabled) {
      setStatus('OFFLINE');
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let statusTimer: number | null = null;
    let attempt = 0;

    const clearStatusTimer = () => {
      if (statusTimer !== null) {
        window.clearTimeout(statusTimer);
        statusTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      const since = lastSeqRef.current;
      const params = new URLSearchParams({ matchId, since: String(since) });
      const url = `${getWebSocketBaseUrl()}/ws?${params.toString()}`;

      if (attempt === 0) {
        setStatus('CONNECTING');
      }
      socket = new WebSocket(url);

      socket.onopen = () => {
        attempt = 0;
        clearStatusTimer();
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data);
          const type = msg?.type;

          if (type === 'replay_complete') {
            clearStatusTimer();
            const finalSeq = Number(msg.lastSequence || 0);
            if (finalSeq > lastSeqRef.current) {
              lastSeqRef.current = finalSeq;
              setLastSequence(finalSeq);
            }
            setReplayedCount(Number(msg.replayedCount || 0));
            setStatus('LIVE');
            return;
          }

          if (type === 'ball') {
            const seq = Number(msg.seq ?? msg.sequenceNumber ?? 0);
            if (seq > 0 && seq <= lastSeqRef.current) {
              // Strictly prevent duplicate delivery processing on the client
              return;
            }
            if (seq > 0) {
              if (seq !== lastSeqRef.current + 1) {
                socket?.close();
                return;
              }
              if (seq > lastSeqRef.current) {
                lastSeqRef.current = seq;
                setLastSequence(seq);
              }
            }
            callbacksRef.current.onBall?.(msg.data as BallWsPayload, Boolean(msg.replayed));
            return;
          }

          if (type === 'innings_summary') {
            callbacksRef.current.onInningsSummary?.(msg.data as InningsHighlight);
            return;
          }

          if (type === 'commentary') {
            callbacksRef.current.onCommentary?.(msg.data as CommentaryItem);
            return;
          }

          if (type === 'chat') {
            callbacksRef.current.onChat?.(msg.data as ChatMessage);
            return;
          }

          if (type === 'match_status') {
            callbacksRef.current.onMatchStatus?.(msg.data as MatchSummary, msg.scorecard as Scorecard | undefined);
            return;
          }

          if (type === 'prediction_scored') {
            callbacksRef.current.onPredictionScored?.(msg.data);
            return;
          }
        } catch {
          // Ignore malformed non-JSON frames
        }
      };

      socket.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed) return;
        attempt += 1;
        // Debounce badge transition so brief sub-second reconnects don't flicker the UI
        clearStatusTimer();
        statusTimer = window.setTimeout(() => {
          if (!disposed) setStatus('RECONNECTING');
        }, 1200);
        const delay = Math.min(10000, attempt === 1 ? 250 : 1000 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        // onclose will trigger reconnection with backoff
      };
    };

    connect();

    return () => {
      disposed = true;
      clearStatusTimer();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, [matchId, enabled]);

  return { status, lastSequence, replayedCount };
}
