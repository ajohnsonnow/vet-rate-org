import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CRISIS_RESOURCES } from "../../utils/crisisInterceptor";
import { useLanguage } from "../../contexts/LanguageContext";
import makeRoomForNotice from "./makeRoomForNotice";

const LINK = "inline-flex min-h-[44px] items-center font-semibold underline";

/** The z-index that decides what `el` is painted over: its outermost one. */
function layerOf(el) {
  let layer = 0;
  for (let node = el; node; node = node.parentElement) {
    const own = Number.parseInt(getComputedStyle(node).zIndex, 10);
    if (!Number.isNaN(own)) layer = own;
  }
  return layer;
}

const TOUR = ".driver-popover";

// A dialog the screen width hides (the phone menu on a wide screen) is not a
// panel anyone is working in. A tour step is hidden between steps, so it stays
// the panel the whole time.
const isShown = (el) => el.matches(TOUR) || el.getClientRects().length > 0;

/**
 * The panel the veteran is working in: the dialog or guided-tour step painted
 * on top, or the docked chat. While the tour runs, nothing outside its step
 * can be clicked.
 */
function panelInFront() {
  let front = null;
  let frontLayer = -Infinity;
  for (const el of document.querySelectorAll(`[aria-modal="true"], ${TOUR}`)) {
    if (!isShown(el)) continue;
    const layer = layerOf(el);
    if (layer >= frontLayer) [front, frontLayer] = [el, layer];
  }
  return (
    front || document.querySelector("[data-docked-assistant]") || document.body
  );
}

/** A <CrisisCard> the tool shows in `panel` already. */
const showsCard = (panel) =>
  [...panel.querySelectorAll('[data-crisis-help][role="status"]')].some(
    (card) => card.getClientRects().length > 0,
  );

function usePanelInFront() {
  const [panel, setPanel] = useState(panelInFront);
  const [hasCard, setHasCard] = useState(() => showsCard(panelInFront()));
  useEffect(() => {
    const update = () => {
      const front = panelInFront();
      setPanel(front);
      setHasCard(showsCard(front));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  return [panel, hasCard];
}

/**
 * The passive 988 notice. It is rendered inside the panel in front, not over
 * it: an open dialog keeps Tab inside itself and hides the rest of the page
 * from screen readers, so a notice outside it could be seen but not used.
 * While the tool there shows the 988 card, the card is the one notice.
 */
export default function CrisisNotice({ onDismiss }) {
  const [panel, hasCard] = usePanelInFront();
  if (hasCard) return null;
  return createPortal(<NoticeBar panel={panel} onDismiss={onDismiss} />, panel);
}

// A column panel makes room for the notice in its own flow, so it covers none
// of the tool's own buttons. Anywhere else, and on a very short screen where
// the column has no room to give, the notice is fixed to the bottom of the
// screen, on top of the phone's bottom bar where that can be pressed, with the
// floating buttons lifted above it, and the panel ends above it
// (makeRoomForNotice). A tour step is the
// exception: it holds the notice in its own text and buttons (index.css), and
// makeRoomForNotice keeps the control it points at in view.
function placementIn(panel) {
  if (panel.matches(TOUR)) return "mt-4 shrink-0 rounded-lg";
  if (panel.classList.contains("flex-col")) {
    return "relative z-20 w-full shrink-0 [@media(max-height:640px)]:fixed [@media(max-height:640px)]:inset-x-0 [@media(max-height:640px)]:bottom-0 [@media(max-height:640px)]:z-[100002]";
  }
  return "fixed inset-x-0 bottom-0 z-[100002]";
}

function NoticeBar({ panel, onDismiss }) {
  const { t } = useLanguage();
  const { phone, text, chat } = CRISIS_RESOURCES;
  const cameFrom = useRef(null);
  const notice = useRef(null);

  useLayoutEffect(() => makeRoomForNotice(panel, notice.current), [panel]);

  const handleDismiss = () => {
    const back = document.contains(cameFrom.current)
      ? cameFrom.current
      : panel.querySelector("button:not([disabled])");
    onDismiss();
    if (panel !== document.body || cameFrom.current) back?.focus();
  };

  return (
    <section /* eslint-disable-line jsx-a11y/no-noninteractive-element-interactions */
      ref={notice}
      data-crisis-help
      aria-label={t("crisis", "title")}
      onFocus={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          cameFrom.current = e.relatedTarget;
        }
      }}
      className={`${placementIn(panel)} bg-va-blue px-4 py-2 text-sm text-white shadow-lg safe-bottom`}
    >
      <Announcement
        words={`${t("crisis", "youAreNotAlone")} ${t("crisis", "message")}`}
      />
      <div className="mx-auto flex max-w-3xl items-start">
        <div className="min-w-0 flex-1">
          <p className="pt-1">
            <strong>{t("crisis", "youAreNotAlone")}</strong>{" "}
            {t("crisis", "message")}
          </p>
          <div className="flex flex-wrap gap-x-5">
            <a href={phone.tel} className={LINK}>
              {phone.display}
            </a>
            <a href={`sms:${text.number}`} className={LINK}>
              {text.display}
            </a>
            <a
              href={chat.url}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK}
            >
              {chat.display}
            </a>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss crisis resources"
          className="ml-2 shrink-0 rounded px-2 hover:bg-white/20 min-h-touch min-w-touch"
        >
          ✕
        </button>
      </div>
    </section>
  );
}

// Screen readers announce a change inside a live region, not a region that
// arrives with its words already in it.
function Announcement({ words }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span role="status" className="sr-only">
      {ready ? words : ""}
    </span>
  );
}
