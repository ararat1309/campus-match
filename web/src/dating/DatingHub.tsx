import { ProfileSurface } from "./ProfileSurface";
import { useSwipeGesture } from "./useSwipeGesture";
import { usePhotoCarousel } from "./usePhotoCarousel";
import { levels, type Level } from "../profile/model";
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

import type { Person, Chat } from "./types";
import { useAsyncAction } from "../shared/useAsyncAction";
import { useClubEntitlements } from "./useClubEntitlements";
import { apiDatingGateway } from "./gateway";
import { createDemoGateway } from "./demoGateway";
import { useDiscovery } from "./useDiscovery";
import { useChatMessages } from "./useChatMessages";
import "./dating.css";
import { Portrait } from "./Portrait";
import { ClubPanel, LikesLocked } from "./Club";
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
export function DatingHub(props: HubProps) {
  const local = useClubEntitlements(
    props.preview,
    props.active,
    !props.clubAccess,
  );
  return <DatingHubView {...props} clubAccess={props.clubAccess || local} />;
}
type HubProps = {
  onBusy: (value: boolean) => void;
  active: Section | "hidden";
  preview: boolean;
  clubAccess?: ReturnType<typeof useClubEntitlements>;
};
function DatingHubView({
  active,
  preview,
  onBusy,
  clubAccess,
}: HubProps & { clubAccess: ReturnType<typeof useClubEntitlements> }) {
  const [gateway, setGateway] = useState(() =>
    preview ? createDemoGateway() : apiDatingGateway,
  );
  const { club, setClub, clubReady, clubError, refreshClub, spent } =
    clubAccess;
  const [clubOpen, setClubOpen] = useState(false);
  const undoRequest = useRef<string | null>(null);
  function permit(kind: "superlike" | "rewind" | "instant") {
    if (!clubReady || club.credits[kind] > 0) return true;
    setClubOpen(true);
    return false;
  }
  const {
    feed,
    setFeed,
    feedReady,
    cursor,
    undoAvailable,
    setUndoAvailable,
    loadFeed,
  } = useDiscovery(gateway);
  const [likes, setLikes] = useState<{ person: Person; kind: string }[]>([]);
  const [direction, setDirection] = useState<"incoming" | "outgoing">(
    "incoming",
  );
  const [likesCursor, setLikesCursor] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatsCursor, setChatsCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Chat | null>(null);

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
  const {
    error,
    setError,
    busy,
    working,
    run: work,
  } = useAsyncAction(() => setNotice(""));
  const { messages, older, loadChat, refreshMessages, loadPrevious } =
    useChatMessages(
      gateway,
      selected,
      setSelected,
      !preview && active === "chats",
      () => working.current,
      setError,
    );
  useEffect(() => onBusy(busy), [busy, onBusy]);
  const person = feed[0];
  async function loadLikes(more = false) {
    const result = await gateway.likes(
      direction,
      more ? likesCursor : null,
      club.active,
    );
    if (result.locked) setClub((c) => ({ ...c, active: false }));
    setLikes((old) => (more ? [...old, ...result.items] : result.items));
    setLikesCursor(result.next_cursor);
  }
  async function loadChats(more = false) {
    const result = await gateway.chats(more ? chatsCursor : null);
    setChats((old) => (more ? [...old, ...result.items] : result.items));
    setChatsCursor(result.next_cursor);
  }
  useEffect(() => {
    setError("");
    setNotice("");
    if (active === "discovery" && !feedReady) void work(() => loadFeed(true));
    if (active === "likes") void work(() => loadLikes());
    if (active === "chats") void work(() => loadChats());
  }, [active, direction, club.active]);
  useEffect(() => {
    setSelected(null);
  }, [active]);
  async function react(target: Person, kind: "pass" | "like" | "superlike") {
    if (kind === "superlike" && !permit("superlike")) return;
    await work(async () => {
      const { matched, conversation_id: cid } = await gateway.swipe(
        target,
        kind,
      );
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
      undoRequest.current ||= crypto.randomUUID();
      const restored = await gateway.undo(undoRequest.current);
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
      await loadChat(chat);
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
      await gateway.intro(instant, { text, client_id: introDraft.current.id });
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
      await gateway.send(selected.id, {
        text,
        client_id: messageDraft.current.id,
      });
      await refreshMessages();
      setMessage("");
      messageDraft.current = null;
    });
  }
  async function accept() {
    if (!selected) return;
    await work(async () => {
      await gateway.accept(selected.id);
      setSelected({ ...selected, accepted: true });
      await loadChats();
    });
  }
  async function block(target: Person) {
    await work(async () => {
      await gateway.block(target);
      setFeed((old) => old.filter((p) => p.id !== target.id));
      setLikes((old) => old.filter((l) => l.person.id !== target.id));
      setChats((old) => old.filter((c) => c.person.id !== target.id));
      setSelected(null);
      setNotice("Пользователь скрыт. Он больше не сможет написать тебе.");
      setUndoAvailable(false);
    });
  }
  async function previousMessages() {
    await work(loadPrevious);
  }
  const hidden = active === "hidden";
  const photoCount = person ? (person.demoColor ? 3 : person.photos.length) : 0;
  const { photoIndex, setPhotoIndex } = usePhotoCarousel(
    person?.id,
    photoCount,
  );
  const { drag, handlers } = useSwipeGesture(person?.id, busy, (kind) => {
    if (person) void react(person, kind);
  });
  return (
    <main className="dating-hub" hidden={hidden}>
      {clubError && (
        <p className="error" role="alert">
          {clubError}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => void refreshClub()}
          >
            Проверить Club снова
          </button>
        </p>
      )}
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
              <ProfileSurface
                appearance={person.club}
                className="discovery-surface"
              >
                <article
                  className="swipe-card"
                  style={{
                    transform: `translateX(${drag}px) rotate(${drag / 25}deg)`,
                  }}
                  {...handlers}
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
                  {person.club?.plate && photoIndex === 0 && (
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
                          setPhotoIndex(
                            (i) => (i - 1 + photoCount) % photoCount,
                          )
                        }
                      >
                        <ChevronLeft />
                      </button>
                      <span>
                        {photoIndex + 1} / {photoCount}
                      </span>
                      <button
                        aria-label="Следующее фото"
                        onClick={() =>
                          setPhotoIndex((i) => (i + 1) % photoCount)
                        }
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
                      {levels[person.study_level as Level]?.label} ·{" "}
                      {person.course} курс
                    </span>
                  </div>
                </article>
                {person.club && (
                  <p className="surface-signature">MSMA Club · Свой почерк</p>
                )}
              </ProfileSurface>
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
              <ProfileSurface appearance={person.club} className="person-about">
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
              </ProfileSurface>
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
                    const fresh = createDemoGateway();
                    setGateway(fresh);
                    void work(async () =>
                      setFeed((await fresh.feed()).profiles),
                    );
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
          {!clubReady ? (
            <p role="status">Проверяем доступ к лайкам…</p>
          ) : !club.active ? (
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
