import { create } from 'zustand';
import type { Action, GameUpdate, HouseRules, JoinResult, RoomView } from '@property-deal/shared';
import { call, socket } from './net/socket';
import { clearCurrent, currentSeat, forgetSeat, saveSeat, type SavedSeat } from './net/seats';
import { soundFor, yourTurnStarted } from './fx/effects';
import { isMuted, playSound, setMuted } from './fx/sound';
import { buzz } from './fx/device';
import { recordGame } from './net/record';

export interface Toast {
  id: number;
  text: string;
  kind: 'error' | 'info';
}

/** An open "how do you want to play this?" dialog. */
export interface ChoiceRequest {
  title: string;
  candidates: Action[];
}

interface AppState {
  connected: boolean;
  /** True until the first automatic rejoin attempt has finished. */
  restoring: boolean;
  room: RoomView | null;
  update: GameUpdate | null;
  toasts: Toast[];
  selectedCard: number | null;
  choice: ChoiceRequest | null;
  /** The How to play / how to win sheet. */
  rulesOpen: boolean;
  busy: boolean;
  muted: boolean;
  /** Changes each time your turn starts, to replay the "Your turn" flash. */
  turnFlash: number;
  /** True after the connection dropped once, so a reconnect can be announced. */
  wasOffline: boolean;

  toast(text: string, kind?: Toast['kind']): void;
  toggleMute(): void;
  dismissToast(id: number): void;
  select(card: number | null): void;
  openChoice(req: ChoiceRequest | null): void;
  toggleRules(open?: boolean): void;

  createRoom(name: string): Promise<boolean>;
  /** Single player: a new room with one computer opponent, started straight away. */
  playSolo(name: string): Promise<boolean>;
  addBot(): Promise<void>;
  removeBot(playerId: string): Promise<void>;
  joinRoom(code: string, name: string): Promise<boolean>;
  rejoin(seat: SavedSeat): Promise<boolean>;
  leaveRoom(): Promise<void>;
  updateSettings(patch: { turnTimerSec?: number; houseRules?: Partial<HouseRules> }): Promise<void>;
  startGame(): Promise<void>;
  send(action: Action): Promise<boolean>;
  rematch(): Promise<void>;
}

let toastId = 0;

function setUrlRoom(code: string | null) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}

export const useApp = create<AppState>((set, get) => {
  const remember = (res: JoinResult, name: string) => {
    saveSeat({ code: res.code, playerId: res.playerId, token: res.token, name });
    setUrlRoom(res.code);
  };

  return {
    connected: socket.connected,
    restoring: true,
    room: null,
    update: null,
    toasts: [],
    selectedCard: null,
    choice: null,
    rulesOpen: false,
    busy: false,
    muted: isMuted(),
    turnFlash: 0,
    wasOffline: false,

    toggleMute() {
      setMuted(!get().muted);
      set({ muted: isMuted() });
    },
    toast(text, kind = 'error') {
      const id = ++toastId;
      if (kind === 'error') playSound('error');
      set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] }));
      setTimeout(() => get().dismissToast(id), 4500);
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
    select(card) {
      set({ selectedCard: card });
    },
    openChoice(req) {
      set({ choice: req });
    },
    toggleRules(open) {
      set((s) => ({ rulesOpen: open ?? !s.rulesOpen }));
    },

    async createRoom(name) {
      const res = await call<JoinResult>('room:create', { name });
      if (!res.ok) return get().toast(res.error), false;
      remember(res, name.trim());
      return true;
    },
    async playSolo(name) {
      if (!(await get().createRoom(name))) return false;
      const added = await call('room:addBot', {});
      if (!added.ok) return get().toast(added.error), false;
      const started = await call('game:start', {});
      if (!started.ok) return get().toast(started.error), false;
      return true;
    },
    async addBot() {
      const res = await call('room:addBot', {});
      if (!res.ok) get().toast(res.error);
    },
    async removeBot(playerId) {
      const res = await call('room:removeBot', { playerId });
      if (!res.ok) get().toast(res.error);
    },
    async joinRoom(code, name) {
      const res = await call<JoinResult>('room:join', { code, name });
      if (!res.ok) return get().toast(res.error), false;
      remember(res, name.trim());
      return true;
    },
    async rejoin(seat) {
      const res = await call<JoinResult>('room:join', { code: seat.code, token: seat.token });
      if (!res.ok) {
        // The room is gone or the seat was released.
        forgetSeat(seat.code, seat.playerId);
        return false;
      }
      remember(res, seat.name);
      return true;
    },
    async leaveRoom() {
      const room = get().room;
      const res = await call('room:leave', {});
      if (!res.ok) return get().toast(res.error);
      if (room) forgetSeat(room.code, room.you);
      clearCurrent();
      setUrlRoom(null);
      set({ room: null, update: null, selectedCard: null, choice: null });
    },
    async updateSettings(patch) {
      const res = await call('room:settings', patch);
      if (!res.ok) get().toast(res.error);
    },
    async startGame() {
      const res = await call('game:start', {});
      if (!res.ok) get().toast(res.error);
    },
    async send(action) {
      set({ busy: true });
      const res = await call('game:intent', { action });
      set({ busy: false });
      if (!res.ok) {
        get().toast(res.error);
        return false;
      }
      set({ selectedCard: null, choice: null });
      return true;
    },
    async rematch() {
      const res = await call('game:rematch', {});
      if (!res.ok) get().toast(res.error);
    },
  };
});

// ---- Socket wiring ----------------------------------------------------------

async function autoRejoin() {
  const app = useApp.getState();
  const cur = currentSeat();
  const urlCode = new URL(window.location.href).searchParams.get('room')?.toUpperCase() ?? null;
  let ok = false;
  // Only this tab's own seat rejoins automatically (a refresh or dropped connection). A fresh tab
  // shows "Rejoin as …" buttons on the home screen instead, so several tabs in one browser can
  // be different players.
  if (cur && (!urlCode || urlCode === cur.code)) ok = await app.rejoin(cur);
  if (!ok && cur) clearCurrent();
  useApp.setState({ restoring: false });
}

socket.on('connect', () => {
  const { wasOffline } = useApp.getState();
  useApp.setState({ connected: true, wasOffline: false });
  void autoRejoin().then(() => {
    if (wasOffline && useApp.getState().room) useApp.getState().toast('Reconnected', 'info');
  });
});
socket.on('disconnect', () => useApp.setState({ connected: false, wasOffline: true }));
socket.on('room:state', (room) => {
  const prev = useApp.getState().room;
  const soloRoom = room.seats.every((s) => s.bot || s.playerId === room.you);
  if (prev && prev.code === room.code && prev.status === 'finished' && room.status === 'lobby' && !soloRoom) {
    useApp.getState().toast('Back in the lobby for a rematch. The host starts the next game.', 'info');
  }
  useApp.setState((s) => ({ room, update: room.status === 'lobby' ? null : s.update }));
});
socket.on('game:update', (update) => {
  const prevView = useApp.getState().update?.view ?? null;
  // Only compare views of the same game (a rematch starts at version 0 again).
  const comparable = prevView && prevView.version <= update.view.version ? prevView : null;
  const sound = soundFor(comparable, update.view);
  if (sound) playSound(sound);
  if (sound === 'alert') buzz(180);
  if (yourTurnStarted(comparable, update.view)) {
    buzz([70, 60, 70]);
    useApp.setState((s) => ({ turnFlash: s.turnFlash + 1 }));
  }
  // Count a finished game in this device's head-to-head record (once per game, even after a reload).
  const room = useApp.getState().room;
  const { winner, players, you } = update.view;
  if (winner && room) {
    const name = (id: string) => players.find((p) => p.id === id)?.name ?? '';
    recordGame(
      `${room.code}:${room.gameNumber}`,
      winner === you,
      name(winner),
      players.filter((p) => p.id !== you).map((p) => p.name),
    );
  }
  useApp.setState((s) => {
    // Drop a stale selection if that card has left the hand.
    const selectedCard = s.selectedCard !== null && update.view.hand.includes(s.selectedCard) ? s.selectedCard : null;
    // Close a choice dialog whose options are no longer legal.
    const choice = s.choice && s.choice.candidates.some((c) => update.legal.some((l) => JSON.stringify(l) === JSON.stringify(c))) ? s.choice : null;
    return { update, selectedCard, choice };
  });
});
socket.on('room:closed', ({ reason }) => {
  const room = useApp.getState().room;
  if (room) forgetSeat(room.code, room.you);
  clearCurrent();
  setUrlRoom(null);
  useApp.setState({ room: null, update: null, selectedCard: null, choice: null });
  useApp.getState().toast(reason, 'info');
});
