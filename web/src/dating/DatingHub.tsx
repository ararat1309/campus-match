import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  PartyPopper,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
  UserRound,
  X,
} from "lucide-react";
import { DetailsSummary, emptyDetails } from "../ProfileDetails";
import { request, personPhoto } from "../api";
import { demoPeople, type Person, type Chat, type Message } from "./demo";
import "./dating.css";
import { ClubPanel, LikesLocked, emptyClub, type ClubState } from "./Club";
import { Dialog } from "./Dialog";
export type Section = "chats" | "likes" | "discovery" | "parties" | "profile";
const tabs = [
  { id: "chats", label: "Чаты", Icon: MessageCircle },
  { id: "likes", label: "Лайки", Icon: Star },
  { id: "discovery", label: "Знакомства", Icon: Heart },
  { id: "parties", label: "Тусовки", Icon: PartyPopper },
  { id: "profile", label: "Профиль", Icon: UserRound },
] as const;
export function BottomNav({
  active,
  onChange,
  disabled,
}: {
  disabled?: boolean;
  active: Section;
  onChange: (tab: Section) => void;
}) {
  return (
    <nav className="bottom-nav" aria-label="Разделы приложения">
      {tabs.map(({ id, label, Icon }) => (
        <button
          type="button"
          disabled={disabled}
          key={id}
          className={`${id === "discovery" ? "nav-heart" : ""} ${active === id ? "active" : ""}`}
          aria-current={active === id ? "page" : undefined}
          onClick={() => onChange(id)}
        >
          <Icon
            size={id === "discovery" ? 27 : 22}
            fill={id === "discovery" && active === id ? "currentColor" : "none"}
          />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
function Portrait({
  person,
  index = 0,
  small = false,
}: {
  person: Person;
  index?: number;
  small?: boolean;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    let loaded = "";
    setUrl("");
    const pid = person.photos[index];
    if (pid)
      void personPhoto(person.id, pid)
        .then((value) => {
          loaded = value;
          if (alive) setUrl(value);
          else URL.revokeObjectURL(value);
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (loaded) URL.revokeObjectURL(loaded);
    };
  }, [person.id, person.photos[index]]);
  return url ? (
    <img
      className={small ? "person-avatar" : "person-photo"}
      src={url}
      alt={`Фото ${person.display_name}`}
    />
  ) : (
    <div
      className={small ? "person-avatar demo-portrait" : "demo-portrait"}
      style={{
        background: person.demoColor || "var(--accent-soft)",
        filter: person.demoColor ? `hue-rotate(${index * 35}deg)` : undefined,
      }}
      aria-label={
        person.demoColor
          ? "Иллюстрация демонстрационной анкеты"
          : "Фото недоступно"
      }
    >
      <div className="portrait-sun" />
      <div className="portrait-head" />
      <div className="portrait-body" />
      {!small && (
        <span>
          {person.demoColor
            ? "Демонстрационная анкета"
            : "Не удалось загрузить фото"}
        </span>
      )}
    </div>
  );
}
export function DatingHub({
  active,
  preview,
  onBusy,
}: {
  onBusy: (value: boolean) => void;
  active: Section | "hidden";
  preview: boolean;
}) {
  const [club, setClub] = useState<ClubState>(emptyClub);
  const [clubOpen, setClubOpen] = useState(false);
  const undoRequest = useRef<string | null>(null);
  async function refreshClub() {
    if (!preview) setClub(await request("/club"));
  }
  useEffect(() => {
    void refreshClub().catch(() => {});
  }, [active]);
  function permit(kind: "superlike" | "rewind" | "instant") {
    if (club.credits[kind] > 0) return true;
    setClubOpen(true);
    return false;
  }
  async function spent(kind: "superlike" | "rewind" | "instant") {
    if (preview)
      setClub((c) => ({
        ...c,
        credits: { ...c.credits, [kind]: Math.max(0, c.credits[kind] - 1) },
      }));
    else await refreshClub().catch(() => {});
  }
  const [feed, setFeed] = useState<Person[]>([]);
  const [feedReady, setFeedReady] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [likes, setLikes] = useState<{ person: Person; kind: string }[]>([]);
  const [direction, setDirection] = useState<"incoming" | "outgoing">(
    "incoming",
  );
  const [likesCursor, setLikesCursor] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatsCursor, setChatsCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [older, setOlder] = useState(false);
  const [message, setMessage] = useState("");
  const messageDraft = useRef<{ text: string; id: string } | null>(null);
  const [instant, setInstant] = useState<Person | null>(null);
  const [intro, setIntro] = useState("");
  const introDraft = useRef<{
    text: string;
    id: string;
    person: string;
  } | null>(null);
  const [match, setMatch] = useState<Chat | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  useEffect(() => onBusy(busy), [busy, onBusy]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [drag, setDrag] = useState(0);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const [undoAvailable, setUndoAvailable] = useState(false);
  const demoSwipes = useRef<{ person: Person; kind: string }[]>([]);
  const demoChats = useRef<Chat[]>([]);
  const demoMessages = useRef<Record<string, Message[]>>({});
  const demoBlocked = useRef(new Set<string>());
  const person = feed[0];
  async function work(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function loadFeed(reset = false) {
    if (preview) {
      setFeed(
        demoPeople.filter(
          (p) =>
            !demoSwipes.current.some((s) => s.person.id === p.id) &&
            !demoChats.current.some((c) => c.person.id === p.id) &&
            !demoBlocked.current.has(p.id),
        ),
      );
      setCursor(null);
    } else {
      const result = await request(
        `/discovery${!reset && cursor ? `?after=${cursor}` : ""}`,
      );
      setFeed(result.profiles);
      setCursor(result.next_cursor);
      setUndoAvailable(result.can_undo);
    }
    setFeedReady(true);
  }
  async function loadLikes(more = false) {
    if (preview && !club.active) {
      setLikes([]);
      return;
    }
    if (preview) {
      setLikes(
        direction === "incoming"
          ? [{ person: demoPeople[0], kind: "like" }].filter(
              (l) =>
                !demoBlocked.current.has(l.person.id) &&
                !demoChats.current.some(
                  (c) => c.person.id === l.person.id && c.accepted,
                ),
            )
          : demoSwipes.current.filter(
              (s) => s.kind !== "pass" && !demoBlocked.current.has(s.person.id),
            ),
      );
      return;
    }
    const result = await request(
      `/likes?direction=${direction}${more && likesCursor ? `&after=${likesCursor}` : ""}`,
    );
    if (result.locked) setClub((c) => ({ ...c, active: false }));
    setLikes((old) => (more ? [...old, ...result.items] : result.items));
    setLikesCursor(result.next_cursor);
  }
  async function loadChats(more = false) {
    if (preview) {
      setChats([...demoChats.current]);
      return;
    }
    const result = await request(
      `/chats${more && chatsCursor ? `?after=${chatsCursor}` : ""}`,
    );
    setChats((old) => (more ? [...old, ...result.items] : result.items));
    setChatsCursor(result.next_cursor);
  }
  useEffect(() => {
    setError("");
    setNotice("");
    setSelected(null);
    if (active === "discovery" && !feedReady) void work(() => loadFeed(true));
    if (active === "likes") void work(() => loadLikes());
    if (active === "chats") void work(() => loadChats());
  }, [active, direction, club.active]);
  useEffect(() => {
    setPhotoIndex(0);
    setDrag(0);
  }, [person?.id]);
  useEffect(() => {
    if (!selected || preview || active !== "chats") return;
    let alive = true;
    const timer = window.setInterval(() => {
      if (document.hidden || working.current) return;
      void request(
        `/chats/${selected.id}/messages?after=${messages.at(-1)?.id || 0}`,
      )
        .then((result) => {
          if (!alive) return;
          setMessages((old) => {
            const ids = new Set(old.map((m) => m.id));
            return [
              ...old,
              ...result.items.filter((m: Message) => !ids.has(m.id)),
            ];
          });
          setSelected((c) =>
            c
              ? { ...c, accepted: result.accepted, incoming: result.incoming }
              : c,
          );
        })
        .catch((e) => {
          if (alive) setError((e as Error).message);
        });
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [selected?.id, active, preview, messages.at(-1)?.id]);
  function demoConversation(
    target: Person,
    accepted: boolean,
    incoming = false,
  ) {
    let c = demoChats.current.find((c) => c.person.id === target.id);
    if (!c) {
      c = {
        id: `chat-${target.id}`,
        person: target,
        accepted,
        incoming,
        last_message: null,
      };
      demoChats.current.unshift(c);
    } else if (accepted) c.accepted = true;
    setChats([...demoChats.current]);
    return { ...c };
  }
  async function react(target: Person, kind: "pass" | "like" | "superlike") {
    if (kind === "superlike" && !permit("superlike")) return;
    await work(async () => {
      let matched = false;
      let cid: string | null = null;
      if (preview) {
        const existing = demoSwipes.current.find(
          (s) => s.person.id === target.id,
        );
        if (existing?.kind === "pass" && kind !== "pass") {
          demoSwipes.current = demoSwipes.current.filter(
            (s) => s.person.id !== target.id,
          );
          demoSwipes.current.push({ person: target, kind });
        } else if (existing && existing.kind !== kind)
          throw new Error(
            "Эта анкета уже оценена. Верни последний пропуск, чтобы изменить выбор.",
          );
        if (!existing) demoSwipes.current.push({ person: target, kind });
        matched = target.id === "demo-anna" && kind !== "pass";
        if (matched) cid = demoConversation(target, true).id;
      } else {
        const r = await request(`/people/${target.id}/swipe`, "POST", { kind });
        matched = r.matched;
        cid = r.conversation_id;
      }
      if (kind === "superlike") await spent("superlike");
      undoRequest.current = null;
      setFeed((old) => old.filter((p) => p.id !== target.id));
      setUndoAvailable(kind === "pass");
      if (matched && cid) {
        setMatch({
          id: cid,
          person: target,
          accepted: true,
          incoming: false,
          last_message: null,
        });
      } else
        setNotice(
          kind === "pass"
            ? "Анкета пропущена"
            : kind === "superlike"
              ? "Суперлайк отправлен"
              : "Лайк отправлен",
        );
      if (active === "likes") await loadLikes();
    });
  }
  async function undo() {
    if (!permit("rewind")) return;
    await work(async () => {
      let restored: Person;
      if (preview) {
        const last = demoSwipes.current.at(-1);
        if (!last || last.kind !== "pass")
          throw new Error("Можно вернуть только последний пропуск.");
        restored = last.person;
        demoSwipes.current.pop();
      } else {
        undoRequest.current ||= crypto.randomUUID();
        restored = await request("/swipes/undo", "POST", {
          request_id: undoRequest.current,
        });
      }
      undoRequest.current = null;
      await spent("rewind");
      setFeed((old) => [restored, ...old.filter((p) => p.id !== restored.id)]);
      setUndoAvailable(false);
      setNotice("Анкета возвращена");
    });
  }
  async function openChat(chat: Chat) {
    setMessage("");
    messageDraft.current = null;
    await work(async () => {
      if (preview) {
        setMessages(demoMessages.current[chat.id] || []);
        setOlder(false);
        setSelected(chat);
      } else {
        const r = await request(`/chats/${chat.id}/messages`);
        setMessages(r.items);
        setOlder(r.has_more);
        setSelected({ ...chat, accepted: r.accepted, incoming: r.incoming });
      }
      setMatch(null);
    });
  }
  async function sendIntro(e: React.FormEvent) {
    e.preventDefault();
    if (!instant || !intro.trim() || !permit("instant")) return;
    await work(async () => {
      const text = intro.trim();
      if (
        !introDraft.current ||
        introDraft.current.text !== text ||
        introDraft.current.person !== instant.id
      )
        introDraft.current = {
          text,
          id: crypto.randomUUID(),
          person: instant.id,
        };
      let c: Chat;
      if (preview) {
        c = demoConversation(instant, false);
        demoMessages.current[c.id] = [
          {
            id: Date.now(),
            text,
            mine: true,
            created_at: new Date().toISOString(),
          },
        ];
        demoChats.current = demoChats.current.map((v) =>
          v.id === c.id ? { ...v, last_message: text } : v,
        );
      } else {
        const r = await request(`/people/${instant.id}/chat`, "POST", {
          text,
          client_id: introDraft.current.id,
        });
        c = {
          id: r.conversation_id,
          person: instant,
          accepted: false,
          incoming: false,
          last_message: text,
        };
      }
      setFeed((old) => old.filter((p) => p.id !== instant.id));
      await spent("instant");
      setInstant(null);
      setIntro("");
      introDraft.current = null;
      setNotice("Запрос отправлен. Ответ появится в чатах.");
      await loadChats();
    });
  }
  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !message.trim()) return;
    await work(async () => {
      const text = message.trim();
      if (!messageDraft.current || messageDraft.current.text !== text)
        messageDraft.current = { text, id: crypto.randomUUID() };
      if (preview) {
        const m = {
          id: Date.now(),
          text,
          mine: true,
          created_at: new Date().toISOString(),
        };
        demoMessages.current[selected.id] = [
          ...(demoMessages.current[selected.id] || []),
          m,
        ];
        setMessages([...demoMessages.current[selected.id]]);
        demoChats.current = demoChats.current.map((c) =>
          c.id === selected.id ? { ...c, last_message: text } : c,
        );
      } else {
        await request(`/chats/${selected.id}/messages`, "POST", {
          text,
          client_id: messageDraft.current.id,
        });
        const r = await request(
          `/chats/${selected.id}/messages?after=${messages.at(-1)?.id || 0}`,
        );
        setMessages((old) => {
          const ids = new Set(old.map((m) => m.id));
          return [...old, ...r.items.filter((m: Message) => !ids.has(m.id))];
        });
      }
      setMessage("");
      messageDraft.current = null;
    });
  }
  async function accept() {
    if (!selected) return;
    await work(async () => {
      if (preview) {
        demoChats.current = demoChats.current.map((c) =>
          c.id === selected.id ? { ...c, accepted: true } : c,
        );
      } else await request(`/chats/${selected.id}/accept`, "POST");
      setSelected({ ...selected, accepted: true });
      await loadChats();
    });
  }
  async function block(target: Person) {
    await work(async () => {
      if (preview) {
        demoBlocked.current.add(target.id);
        demoChats.current = demoChats.current.filter(
          (c) => c.person.id !== target.id,
        );
      } else await request(`/people/${target.id}/block`, "POST");
      setFeed((old) => old.filter((p) => p.id !== target.id));
      setLikes((old) => old.filter((l) => l.person.id !== target.id));
      setChats((old) => old.filter((c) => c.person.id !== target.id));
      setSelected(null);
      setNotice("Пользователь скрыт. Он больше не сможет написать тебе.");
      setUndoAvailable(false);
    });
  }
  async function previousMessages() {
    if (!selected || !messages.length) return;
    await work(async () => {
      const r = await request(
        `/chats/${selected.id}/messages?before=${messages[0].id}`,
      );
      setMessages((old) => [...r.items, ...old]);
      setOlder(r.has_more);
    });
  }
  const hidden = active === "hidden";
  const photoCount = person ? (person.demoColor ? 3 : person.photos.length) : 0;
  return (
    <main className="dating-hub" hidden={hidden}>
      {active === "profile" && (
        <button className="club-entry" onClick={() => setClubOpen(true)}>
          <strong>MSMA CLUB</strong>
          <span>
            {club.active
              ? "Мой номер и оформление"
              : "Твой персональный пропуск"}{" "}
            →
          </span>
        </button>
      )}
      {clubOpen && (
        <ClubPanel
          value={club}
          preview={preview}
          onChange={setClub}
          onClose={() => setClubOpen(false)}
        />
      )}

      {active === "discovery" && (
        <>
          <div className="section-heading">
            <div>
              <div className="eyebrow">ТВОЙ КРУГ</div>
              <h1>Знакомства</h1>
            </div>
            <span className="campus-pill">
              <ShieldCheck size={14} />
              Студенты
            </span>
          </div>
          {preview && (
            <p className="demo-hint">
              Вымышленные анкеты для проверки интерфейса.
            </p>
          )}
          {person ? (
            <>
              <article
                className="swipe-card"
                style={{
                  transform: `translateX(${drag}px) rotate(${drag / 25}deg)`,
                }}
                onPointerDown={(e) => {
                  if (busy || (e.target as HTMLElement).closest("button"))
                    return;
                  gesture.current = {
                    x: e.clientX,
                    y: e.clientY,
                    id: e.pointerId,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const g = gesture.current;
                  if (!g) return;
                  const dx = e.clientX - g.x,
                    dy = e.clientY - g.y;
                  if (Math.abs(dy) > Math.abs(dx) && Math.abs(dx) < 20) {
                    gesture.current = null;
                    setDrag(0);
                    return;
                  }
                  setDrag(Math.max(-160, Math.min(160, dx)));
                }}
                onPointerUp={(e) => {
                  const g = gesture.current;
                  gesture.current = null;
                  setDrag(0);
                  if (!g) return;
                  const dx = e.clientX - g.x,
                    dy = e.clientY - g.y;
                  if (Math.abs(dx) > 85 && Math.abs(dx) > Math.abs(dy) * 1.2)
                    void react(person, dx > 0 ? "like" : "pass");
                }}
                onPointerCancel={() => {
                  gesture.current = null;
                  setDrag(0);
                }}
              >
                <Portrait person={person} index={photoIndex} />
                {photoCount > 1 && (
                  <div
                    className="photo-progress"
                    aria-label={`Фото ${photoIndex + 1} из ${photoCount}`}
                  >
                    {Array.from({ length: photoCount }, (_, i) => (
                      <button
                        key={i}
                        aria-label={`Открыть фото ${i + 1}`}
                        aria-current={i === photoIndex ? "true" : undefined}
                        onClick={() => setPhotoIndex(i)}
                      />
                    ))}
                  </div>
                )}
                {person.club && photoIndex === 0 && (
                  <div className={`club-plate ${person.club.palette}`}>
                    <b>{person.club.plate}</b>
                    <small>MSMA CLUB</small>
                  </div>
                )}

                {photoCount > 1 && (
                  <div className="photo-navigation">
                    <button
                      aria-label="Предыдущее фото"
                      onClick={() =>
                        setPhotoIndex((i) => (i - 1 + photoCount) % photoCount)
                      }
                    >
                      <ChevronLeft />
                    </button>
                    <span>
                      {photoIndex + 1} / {photoCount}
                    </span>
                    <button
                      aria-label="Следующее фото"
                      onClick={() => setPhotoIndex((i) => (i + 1) % photoCount)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                )}
                {Math.abs(drag) > 25 && (
                  <div className={`swipe-stamp ${drag > 0 ? "yes" : "no"}`}>
                    {drag > 0 ? "НРАВИТСЯ" : "ПРОПУСТИТЬ"}
                  </div>
                )}
                <div className="swipe-caption">
                  <h2>
                    {person.display_name}, {person.age}
                    <ShieldCheck size={20} />
                  </h2>
                  <p>{person.university_name}</p>
                  <span>
                    {
                      (
                        {
                          bachelor: "Бакалавриат",
                          master: "Магистратура",
                          specialist: "Специалитет",
                        } as Record<string, string>
                      )[person.study_level]
                    }{" "}
                    · {person.course} курс
                  </span>
                </div>
              </article>
              <div className="swipe-actions" aria-label="Действия с анкетой">
                <button
                  className="pass-action"
                  disabled={busy}
                  aria-label="Пропустить анкету"
                  onClick={() => void react(person, "pass")}
                >
                  <X size={26} />
                </button>
                <button
                  disabled={busy || !undoAvailable}
                  aria-label="Вернуть последний пропуск"
                  onClick={() => void undo()}
                >
                  <RotateCcw size={21} />
                </button>
                <button
                  className="super-action"
                  disabled={busy}
                  aria-label="Суперлайк"
                  onClick={() => void react(person, "superlike")}
                >
                  <Star size={31} fill="currentColor" />
                </button>
                <button
                  disabled={busy}
                  aria-label="Моментальный чат"
                  onClick={() => {
                    if (!permit("instant")) return;
                    setInstant(person);
                    setIntro("");
                  }}
                >
                  <MessageCircle size={22} />
                </button>
                <button
                  className="like-action"
                  disabled={busy}
                  aria-label="Лайк"
                  onClick={() => void react(person, "like")}
                >
                  <Heart size={27} fill="currentColor" />
                </button>
              </div>
              <p className="swipe-instruction">
                Влево — пропустить · вправо — нравится
                <br />
                Фото — по стрелкам на карточке
              </p>
              <section className="person-about">
                <p>{person.bio}</p>
                <DetailsSummary
                  value={{ ...emptyDetails, ...person.details }}
                />
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void block(person)}
                >
                  Скрыть и заблокировать
                </button>
              </section>
            </>
          ) : (
            <section className="empty-section">
              <Heart size={42} />
              <h2>
                {busy && !feedReady ? "Ищем твой круг…" : "Пока все анкеты"}
              </h2>
              <p>Новые знакомства ещё впереди.</p>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void work(() => loadFeed(!cursor))}
              >
                {cursor ? "Ещё анкеты" : "Обновить"}
              </button>
              <button
                className="text-button"
                disabled={busy || !undoAvailable}
                onClick={() => void undo()}
              >
                Вернуть последний пропуск
              </button>
              {preview && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    demoSwipes.current = [];
                    demoChats.current = [];
                    demoMessages.current = {};
                    demoBlocked.current.clear();
                    setFeed([...demoPeople]);
                    setChats([]);
                    setLikes([]);
                    setUndoAvailable(false);
                    setNotice("");
                    setError("");
                  }}
                >
                  Повторить демо
                </button>
              )}
            </section>
          )}
        </>
      )}
      {active === "likes" && (
        <>
          <div className="section-heading">
            <h1>Лайки</h1>
            <Heart size={23} />
          </div>
          {!club.active ? (
            <LikesLocked onOpen={() => setClubOpen(true)} />
          ) : (
            <>
              <div className="segmented">
                <button
                  disabled={busy}
                  aria-pressed={direction === "incoming"}
                  onClick={() => setDirection("incoming")}
                >
                  Тебе
                </button>
                <button
                  disabled={busy}
                  aria-pressed={direction === "outgoing"}
                  onClick={() => setDirection("outgoing")}
                >
                  От тебя
                </button>
              </div>
              {!likes.length ? (
                <section className="empty-section">
                  <Heart size={40} />
                  <h2>Всё впереди</h2>
                  <p>
                    {direction === "incoming"
                      ? "Здесь появятся люди, которым ты понравишься."
                      : "Отправь первый лайк в знакомствах."}
                  </p>
                </section>
              ) : (
                <div className="people-list">
                  {likes.map(({ person: p, kind }) => (
                    <article key={p.id} className="like-row">
                      <Portrait person={p} small />
                      <div>
                        <h2>
                          {p.display_name}, {p.age}{" "}
                          {kind === "superlike" && <Star size={15} />}
                        </h2>
                        <p>{p.university_name}</p>
                        {direction === "incoming" && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => void react(p, "like")}
                          >
                            Лайк в ответ
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {likesCursor && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void work(() => loadLikes(true))}
                >
                  Ещё лайки
                </button>
              )}
              <button
                className="text-button"
                disabled={busy}
                onClick={() => void work(() => loadLikes())}
              >
                Обновить
              </button>
            </>
          )}
        </>
      )}
      {active === "chats" &&
        (selected ? (
          <>
            <div className="chat-heading">
              <button
                className="icon-button"
                aria-label="К списку чатов"
                onClick={() => {
                  setSelected(null);
                  void work(() => loadChats());
                }}
              >
                <ArrowLeft />
              </button>
              <Portrait person={selected.person} small />
              <div>
                <h2>{selected.person.display_name}</h2>
                <p>
                  {selected.accepted
                    ? "Вы можете общаться"
                    : "Запрос на общение"}
                </p>
              </div>
            </div>
            {older && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => void previousMessages()}
              >
                Ранние сообщения
              </button>
            )}
            <div className="message-list" aria-live="polite">
              {!messages.length && (
                <p className="empty-conversation">Начни с простого «Привет».</p>
              )}
              {messages.map((m) => (
                <div className={`message ${m.mine ? "mine" : ""}`} key={m.id}>
                  <p>{m.text}</p>
                  <time>
                    {new Date(m.created_at).toLocaleTimeString("ru", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
              ))}
            </div>
            {selected.accepted ? (
              <form className="message-composer" onSubmit={sendMessage}>
                <textarea
                  aria-label="Сообщение"
                  placeholder="Сообщение…"
                  maxLength={2000}
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={busy}
                />
                <button
                  aria-label="Отправить сообщение"
                  disabled={busy || !message.trim()}
                >
                  <Send size={21} />
                </button>
              </form>
            ) : (
              <div className="request-panel">
                <p>
                  {selected.incoming
                    ? "Принять запрос и начать общение?"
                    : "Первое сообщение отправлено. Ждём ответа собеседника."}
                </p>
                {(selected.incoming || preview) && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void accept()}
                  >
                    {selected.incoming
                      ? "Принять запрос"
                      : "Демо: принять запрос"}
                  </button>
                )}
                {selected.incoming && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => void block(selected.person)}
                  >
                    Отклонить и заблокировать
                  </button>
                )}
              </div>
            )}
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void block(selected.person)}
            >
              Заблокировать собеседника
            </button>
          </>
        ) : (
          <>
            <div className="section-heading">
              <h1>Чаты</h1>
              <MessageCircle size={25} />
            </div>
            {!chats.length ? (
              <section className="empty-section">
                <MessageCircle size={42} />
                <h2>Начните с симпатии</h2>
                <p>Взаимные лайки и запросы на общение появятся здесь.</p>
              </section>
            ) : (
              chats.map((c) => (
                <button
                  className="chat-row"
                  key={c.id}
                  disabled={busy}
                  onClick={() => void openChat(c)}
                >
                  <Portrait person={c.person} small />
                  <span>
                    <strong>{c.person.display_name}</strong>
                    <small>
                      {!c.accepted
                        ? c.incoming
                          ? "Новый запрос"
                          : "Запрос отправлен"
                        : c.last_message || "Вы понравились друг другу"}
                    </small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))
            )}
            {chatsCursor && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void work(() => loadChats(true))}
              >
                Ещё чаты
              </button>
            )}
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void work(() => loadChats())}
            >
              Обновить
            </button>
          </>
        ))}
      {active === "parties" && (
        <>
          <div className="section-heading">
            <h1>Тусовки</h1>
            <PartyPopper size={25} />
          </div>
          <section className="empty-section">
            <PartyPopper size={45} />
            <h2>Скоро соберёмся</h2>
            <p>
              Здесь будут студенческие встречи и вечеринки. Пока событий нет.
            </p>
          </section>
        </>
      )}
      {notice && (
        <p className="dating-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {match && (
        <Dialog title="Взаимная симпатия" onClose={() => setMatch(null)}>
          <div className="match-symbol">
            <Heart fill="currentColor" size={42} />
          </div>
          <h2>Это взаимно!</h2>
          <p>Ты и {match.person.display_name} понравились друг другу.</p>
          <p>Диалог уже появился в разделе «Чаты».</p>
          <button className="primary" onClick={() => setMatch(null)}>
            Продолжить знакомства
          </button>
        </Dialog>
      )}
      {instant && (
        <Dialog
          title="Моментальный чат"
          onClose={() => {
            if (!busy) setInstant(null);
          }}
        >
          <button
            className="modal-close icon-button"
            aria-label="Закрыть моментальный чат"
            disabled={busy}
            onClick={() => setInstant(null)}
          >
            <X />
          </button>
          <h2>Привет, {instant.display_name}</h2>
          <p>
            Отправь первое сообщение. Если собеседник примет запрос, вы сможете
            продолжить общение.
          </p>
          <form onSubmit={sendIntro}>
            <textarea
              aria-label="Первое сообщение"
              required
              maxLength={2000}
              rows={4}
              placeholder="Что вас объединяет?"
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
            />
            <button className="primary" disabled={busy || !intro.trim()}>
              Отправить запрос
              <Send size={18} />
            </button>
          </form>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </main>
  );
}
