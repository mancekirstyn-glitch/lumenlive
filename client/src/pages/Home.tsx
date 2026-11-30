import { useEffect, useMemo, useRef, useState } from "react";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { formatAud } from "@shared/payments";
import {
  Bell,
  Camera,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Coins,
  Compass,
  Heart,
  Home as HomeIcon,
  Laptop2,
  LogIn,
  LogOut,
  MessageCircle,
  Mic2,
  MicOff,
  MoreHorizontal,
  Radio,
  ReceiptText,
  Search,
  Send,
  Settings2,
  Square,
  Sparkles,
  Star,
  Tv2,
  Users,
  Video,
  VideoOff,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";

type Creator = {
  id: string;
  name: string;
  handle: string;
  category: string;
  viewers: string;
  viewersValue: number;
  tag: string;
  accent: string;
  secondary: string;
  avatar: string;
  location: string;
};

const creators: Creator[] = [
  {
    id: "mira",
    name: "Mira Sol",
    handle: "@mirasol",
    category: "Music",
    viewers: "2.4K",
    viewersValue: 2400,
    tag: "Late-night vinyl",
    accent: "#d9a44a",
    secondary: "#713e5a",
    avatar: "MS",
    location: "Lisbon",
  },
  {
    id: "aiko",
    name: "Aiko Room",
    handle: "@aikoroom",
    category: "Talk",
    viewers: "1.8K",
    viewersValue: 1800,
    tag: "Ask me anything",
    accent: "#78a8a7",
    secondary: "#294458",
    avatar: "AR",
    location: "Osaka",
  },
  {
    id: "noah",
    name: "Noah Venn",
    handle: "@noahvenn",
    category: "Creative",
    viewers: "986",
    viewersValue: 986,
    tag: "Studio session",
    accent: "#f16c4f",
    secondary: "#402a50",
    avatar: "NV",
    location: "Montreal",
  },
  {
    id: "sora",
    name: "Sora Signal",
    handle: "@sorasignal",
    category: "Gaming",
    viewers: "742",
    viewersValue: 742,
    tag: "Cozy questing",
    accent: "#b7dd72",
    secondary: "#244544",
    avatar: "SS",
    location: "Seoul",
  },
  {
    id: "elias",
    name: "Elias North",
    handle: "@eliasnorth",
    category: "Travel",
    viewers: "614",
    viewersValue: 614,
    tag: "Street food walk",
    accent: "#e27e56",
    secondary: "#2f3858",
    avatar: "EN",
    location: "Mexico City",
  },
  {
    id: "lena",
    name: "Lena & Light",
    handle: "@lenalight",
    category: "Creative",
    viewers: "431",
    viewersValue: 431,
    tag: "Morning sketchbook",
    accent: "#eeafc8",
    secondary: "#493a62",
    avatar: "LL",
    location: "Helsinki",
  },
  {
    id: "remy",
    name: "Remy Afterdark",
    handle: "@remyafterdark",
    category: "Talk",
    viewers: "388",
    viewersValue: 388,
    tag: "Unfiltered notes",
    accent: "#8d93ed",
    secondary: "#382d55",
    avatar: "RA",
    location: "Paris",
  },
  {
    id: "juniper",
    name: "Juniper FM",
    handle: "@juniperfm",
    category: "Music",
    viewers: "267",
    viewersValue: 267,
    tag: "Soft focus radio",
    accent: "#edc46c",
    secondary: "#423b2b",
    avatar: "JF",
    location: "Melbourne",
  },
];

const categories = ["All rooms", "Music", "Talk", "Creative", "Gaming", "Travel"];

const chatSeed = [
  { name: "mossy.morning", text: "That bassline is unreal.", color: "#f5bd62" },
  { name: "Jules", text: "Sending good energy from Berlin ✦", color: "#8ed1c4" },
  { name: "cameron_w", text: "The orange light is perfect", color: "#db8a70" },
  { name: "littleorbit", text: "New here — this feels cozy", color: "#bd9bed" },
];

function formatCount(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}K` : value.toString();
}

function Avatar({ creator, small = false }: { creator: Creator; small?: boolean }) {
  return (
    <div
      className={`avatar ${small ? "avatar-small" : ""}`}
      style={{ background: `linear-gradient(135deg, ${creator.accent}, ${creator.secondary})` }}
      aria-label={`${creator.name} avatar`}
    >
      {creator.avatar}
    </div>
  );
}

function SignalBars() {
  return (
    <span className="signal-bars" aria-label="Live signal strength">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export default function Home() {
  const { user, loading: authLoading, isAuthenticated, logout } = useAuth();
  const walletQuery = trpc.wallet.summary.useQuery(undefined, { enabled: isAuthenticated });
  const payidCatalogQuery = trpc.wallet.payidCatalog.useQuery();
  const payidOrdersQuery = trpc.wallet.myPayidOrders.useQuery(undefined, { enabled: isAuthenticated });
  const [adminPage, setAdminPage] = useState(1);
  const adminPayidOrdersQuery = trpc.admin.payidOrders.useQuery({ page: adminPage, pageSize: 10 }, { enabled: user?.role === "admin" });
  const tipMutation = trpc.wallet.tip.useMutation();
  const createPayidOrderMutation = trpc.wallet.createPayidOrder.useMutation();
  const submitPayidEvidenceMutation = trpc.wallet.submitPayidEvidence.useMutation();
  const reviewPayidOrderMutation = trpc.admin.reviewPayidOrder.useMutation();
  const claimPayidOrderMutation = trpc.admin.claimPayidOrder.useMutation();
  const [activeCategory, setActiveCategory] = useState("All rooms");
  const [query, setQuery] = useState("");
  const [activeCreatorId, setActiveCreatorId] = useState("mira");
  const [following, setFollowing] = useState<string[]>([]);
  const [liked, setLiked] = useState(false);
  const [reactionCount, setReactionCount] = useState(128);
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState(chatSeed);
  const [notice, setNotice] = useState("");
  const [activeNav, setActiveNav] = useState("Discover");
  const [walletOpen, setWalletOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState("Late-night signal");
  const [broadcastCategory, setBroadcastCategory] = useState("Music");
  const [mediaStreamReady, setMediaStreamReady] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [studioError, setStudioError] = useState("");
  const studioVideoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [activePayidOrder, setActivePayidOrder] = useState<{ id: number; referenceId: string; tokenAmount: number; priceCents: number; status: string } | null>(null);
  const [evidenceSenderName, setEvidenceSenderName] = useState("");
  const [evidenceBankReference, setEvidenceBankReference] = useState("");
  const [evidenceTransferredAt, setEvidenceTransferredAt] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");

  const activeCreator = creators.find((creator) => creator.id === activeCreatorId) ?? creators[0];
  const roomTipsQuery = trpc.wallet.recentTips.useQuery({ roomId: activeCreatorId });

  useEffect(() => {
    if (studioVideoRef.current && mediaStreamRef.current) studioVideoRef.current.srcObject = mediaStreamRef.current;
  }, [studioOpen, mediaStreamReady]);

  useEffect(() => () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const filteredCreators = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return creators.filter((creator) => {
      const inCategory = activeCategory === "All rooms" || creator.category === activeCategory;
      const inSearch = !normalizedQuery || `${creator.name} ${creator.handle} ${creator.category} ${creator.tag}`.toLowerCase().includes(normalizedQuery);
      return inCategory && inSearch;
    });
  }, [activeCategory, query]);

  const toggleFollow = (creatorId: string) => {
    setFollowing((current) => current.includes(creatorId) ? current.filter((id) => id !== creatorId) : [...current, creatorId]);
    setNotice(following.includes(creatorId) ? "Removed from your following list" : "Added to your following list");
    window.setTimeout(() => setNotice(""), 2200);
  };

  const sendMessage = () => {
    const cleanMessage = message.trim();
    if (!cleanMessage) return;
    setChat((current) => [...current, { name: "you", text: cleanMessage, color: activeCreator.accent }]);
    setMessage("");
  };

  const react = () => {
    setLiked((current) => !current);
    setReactionCount((current) => (liked ? current - 1 : current + 1));
  };

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(""), 2400);
  };

  const handleLogin = () => {
    try {
      startLogin();
    } catch {
      showNotice("Sign in is not available in this preview yet");
    }
  };

  const openPurchase = () => {
    if (!isAuthenticated) {
      showNotice("Sign in to buy tokens");
      handleLogin();
      return;
    }
    setWalletOpen(false);
    setPurchaseOpen(true);
  };

  const openLiveStudio = () => {
    if (!isAuthenticated) {
      showNotice("Sign in to start a live room");
      handleLogin();
      return;
    }
    setStudioError("");
    setStudioOpen(true);
  };

  const closeLiveStudio = () => {
    if (broadcasting) {
      setStudioOpen(false);
      return;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setMediaStreamReady(false);
    setStudioOpen(false);
  };

  const startMediaPreview = async () => {
    setStudioError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setStudioError("Camera preview is not available in this browser or connection.");
      return;
    }
    try {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      mediaStreamRef.current = stream;
      setCameraEnabled(stream.getVideoTracks().some((track) => track.enabled));
      setMicrophoneEnabled(stream.getAudioTracks().some((track) => track.enabled));
      setMediaStreamReady(true);
    } catch {
      setStudioError("Camera and microphone access was blocked. Allow access in your browser to preview your stream.");
    }
  };

  const toggleCamera = () => {
    const nextEnabled = !cameraEnabled;
    mediaStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = nextEnabled; });
    setCameraEnabled(nextEnabled);
  };

  const toggleMicrophone = () => {
    const nextEnabled = !microphoneEnabled;
    mediaStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = nextEnabled; });
    setMicrophoneEnabled(nextEnabled);
  };

  const startBroadcast = () => {
    if (!mediaStreamReady) {
      setStudioError("Start the camera preview before going live.");
      return;
    }
    if (!broadcastTitle.trim()) {
      setStudioError("Add a title so viewers know what is happening in your room.");
      return;
    }
    setBroadcasting(true);
    showNotice("Your live studio is on — public delivery is the next streaming stage");
  };

  const stopBroadcast = () => {
    setBroadcasting(false);
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setMediaStreamReady(false);
    setStudioOpen(false);
    showNotice("Broadcast ended");
  };

  const createPayidOrder = (packId: "spark" | "orbit" | "nebula") => {
    createPayidOrderMutation.mutate({ packId }, {
      onSuccess: ({ order }) => {
        setActivePayidOrder(order);
        payidOrdersQuery.refetch();
        showNotice("PayID order created — follow the transfer instructions");
      },
      onError: (error) => showNotice(error.message || "That PayID order could not be created"),
    });
  };

  const submitPayidEvidence = () => {
    if (!activePayidOrder) return;
    submitPayidEvidenceMutation.mutate({
      orderId: activePayidOrder.id,
      claimedAmountCents: activePayidOrder.priceCents,
      transferredAt: evidenceTransferredAt ? new Date(evidenceTransferredAt).toISOString() : null,
      senderName: evidenceSenderName.trim() || null,
      bankReference: evidenceBankReference.trim() || null,
      evidenceNote: evidenceNote.trim() || null,
    }, {
      onSuccess: () => {
        payidOrdersQuery.refetch();
        showNotice("Transfer evidence submitted for review");
      },
      onError: (error) => showNotice(error.message || "Evidence could not be submitted"),
    });
  };

  const reviewPayidOrder = (orderId: number, decision: "approved" | "rejected") => {
    const note = decision === "rejected" ? window.prompt("Add a short reason for rejecting this transfer:", "Transfer could not be verified") : undefined;
    if (decision === "rejected" && note === null) return;
    reviewPayidOrderMutation.mutate({ orderId, decision, reasonCode: decision === "approved" ? "transfer_verified" : "manual_review_rejected", note: note || undefined, requestId: crypto.randomUUID() }, {
      onSuccess: () => {
        adminPayidOrdersQuery.refetch();
        showNotice(decision === "approved" ? "Transfer approved and tokens credited" : "Transfer marked rejected");
      },
      onError: (error) => showNotice(error.message || "That order could not be reviewed"),
    });
  };

  const claimPayidOrder = (orderId: number) => {
    claimPayidOrderMutation.mutate({ orderId, requestId: crypto.randomUUID() }, {
      onSuccess: () => {
        adminPayidOrdersQuery.refetch();
        showNotice("Order claimed for your review");
      },
      onError: (error) => showNotice(error.message || "That order could not be claimed"),
    });
  };

  const sendTip = (amount: number) => {
    if (!isAuthenticated) {
      showNotice("Sign in to send tokens to a room");
      handleLogin();
      return;
    }
    tipMutation.mutate({
      amount,
      creatorId: activeCreator.id,
      roomId: activeCreator.id,
      idempotencyKey: crypto.randomUUID(),
    }, {
      onSuccess: (result) => {
        walletQuery.refetch();
        roomTipsQuery.refetch();
        showNotice(result.alreadyProcessed ? "That tip was already sent" : `${amount} tokens sent to ${result.creatorName} · ${result.balance} left`);
      },
      onError: (error) => showNotice(error.message || "That tip could not be sent"),
    });
  };

  return (
    <div className="app-shell">
      <aside className="side-rail">
        <div className="brand-mark" aria-label="Lumen Live home">
          <span className="brand-orbit" />
          <span className="brand-word">lumen<span>.</span></span>
        </div>
        <div className="rail-rule" />
        <nav className="rail-nav" aria-label="Primary navigation">
          {[
            { label: "Discover", icon: HomeIcon },
            { label: "Following", icon: Star },
            { label: "Events", icon: Radio },
          ].map(({ label, icon: Icon }) => (
            <button className={`rail-link ${activeNav === label ? "is-active" : ""}`} key={label} onClick={() => setActiveNav(label)}>
              <Icon size={18} strokeWidth={activeNav === label ? 2.5 : 1.7} />
              <span>{label}</span>
              {label === "Following" && following.length > 0 && <b className="nav-count">{following.length}</b>}
            </button>
          ))}
        </nav>
        <div className="rail-spacer" />
        <div className="rail-tip"><Sparkles size={15} /><span>Curated<br />for you</span></div>
        <button className="rail-link rail-link-muted"><Settings2 size={18} /><span>Settings</span></button>
        <div className="profile-chip">
          <span className="profile-initial">{user?.name?.slice(0, 1).toUpperCase() || "L"}</span>
          <span className="profile-name">{user?.name || "Guest"}</span>
          {isAuthenticated ? <button className="profile-logout" onClick={() => logout()} aria-label="Sign out"><LogOut size={13} /></button> : <button className="profile-logout" onClick={handleLogin} aria-label="Sign in"><LogIn size={13} /></button>}
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-orbit" /><span className="brand-word">lumen<span>.</span></span></div>
          <div className="topbar-context"><span className="eyebrow">Saturday, 29 Nov</span><span className="context-divider" /><span className="context-message">Your live window is open</span></div>
          <div className="topbar-actions">
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><span className="notification-dot" /></button>
            <button className="icon-button" aria-label="Help"><CircleHelp size={18} /></button>
            {isAuthenticated && <div className="wallet-menu">
              <button className="wallet-pill" onClick={() => setWalletOpen((open) => !open)} aria-expanded={walletOpen}>
                <Coins size={15} /><strong>{walletQuery.data?.wallet.balance ?? "—"}</strong><span>tokens</span><ChevronDown size={13} />
              </button>
              {walletOpen && <div className="wallet-popover">
                <div className="wallet-popover-head"><div><span className="eyebrow">Your wallet</span><strong>{walletQuery.data?.wallet.balance ?? 0} tokens</strong></div><Coins size={18} /></div>
                <button className="buy-tokens-button" onClick={openPurchase}><Sparkles size={14} /> Buy tokens via PayID <ChevronRight size={14} /></button>
                <div className="wallet-popover-note"><ReceiptText size={14} /> Token activity stays in your Lumen wallet.</div>
                <div className="wallet-history">
                  {(walletQuery.data?.transactions ?? []).slice(0, 5).map((transaction) => <div className="wallet-history-row" key={transaction.id}><span className={`wallet-history-icon ${transaction.type}`}><Coins size={12} /></span><div><strong>{transaction.type === "debit" ? `Tip · ${transaction.creatorName || "room"}` : "Welcome tokens"}</strong><span>{new Date(transaction.createdAt).toLocaleDateString()}</span></div><b className={transaction.type === "debit" ? "debit" : "credit"}>{transaction.type === "debit" ? "−" : "+"}{transaction.amount}</b></div>)}
                  {!walletQuery.data?.transactions?.length && <span className="wallet-empty">Your wallet activity will appear here.</span>}
                </div>
              </div>}
            </div>}
            {!authLoading && !isAuthenticated && <button className="login-button" onClick={handleLogin}><LogIn size={15} /> Sign in</button>}
            <button className={`start-button ${broadcasting ? "is-broadcasting" : ""}`} onClick={openLiveStudio}><Video size={15} /> {broadcasting ? "Live studio" : "Go live"}</button>
          </div>
        </header>

        <div className="content-wrap">
          <section className="intro-row">
            <div>
              <p className="eyebrow accent-eyebrow"><span className="eyebrow-pulse" /> Live now</p>
              <h1>Find your <em>frequency.</em></h1>
              <p className="intro-copy">Small rooms, big energy. Tune into creators making something worth staying for.</p>
            </div>
            <div className="live-total"><strong>8,492</strong><span>people are exploring<br />the live spectrum</span></div>
          </section>

          <section className="feature-layout" aria-label="Featured live room">
            <div className="feature-card">
              <div className="feature-art" style={{ background: `radial-gradient(circle at 74% 21%, ${activeCreator.accent} 0 7%, transparent 30%), radial-gradient(circle at 25% 80%, ${activeCreator.secondary} 0 13%, transparent 43%), linear-gradient(135deg, #17131d 5%, #432740 56%, #be7050 150%)` }}>
                <div className="art-grid" />
                <div className="art-orb orb-one" /><div className="art-orb orb-two" />
                <div className="feature-topline"><span className="live-pill"><i /> LIVE</span><span className="feature-viewers"><Users size={13} /> {activeCreator.viewers} watching</span></div>
                <div className="feature-art-copy"><span className="eyebrow">Featured room / 04</span><strong>{activeCreator.tag}</strong><span className="art-location"><Compass size={12} /> {activeCreator.location}</span></div>
                <button className="play-button" onClick={() => setNotice(`You are now watching ${activeCreator.name}`)} aria-label={`Open ${activeCreator.name}'s room`}><span className="play-triangle" /></button>
              </div>
              <div className="feature-meta">
                <div className="creator-identity"><Avatar creator={activeCreator} /><div><div className="identity-name-row"><strong>{activeCreator.name}</strong><span className="verified">✓</span></div><span>{activeCreator.handle} <span className="meta-dot">·</span> {activeCreator.category}</span></div></div>
                <div className="feature-meta-actions"><button className={`follow-button ${following.includes(activeCreator.id) ? "is-following" : ""}`} onClick={() => toggleFollow(activeCreator.id)}>{following.includes(activeCreator.id) ? "Following" : "Follow"}</button><button className="more-button" aria-label="More room options"><MoreHorizontal size={18} /></button></div>
              </div>
            </div>

            <aside className="room-panel">
              <div className="room-panel-header"><div><span className="eyebrow">In the room</span><strong>{activeCreator.name}'s notes</strong></div><button className="more-button"><MoreHorizontal size={18} /></button></div>
              <div className="room-summary"><span className="room-summary-icon"><Mic2 size={16} /></span><span>Live from the <strong>{activeCreator.category.toLowerCase()}</strong> side of the internet.</span></div>
              {roomTipsQuery.data && roomTipsQuery.data.length > 0 && <div className="tip-activity"><span className="eyebrow">Recent support</span>{roomTipsQuery.data.slice(0, 2).map((tip) => <div className="tip-activity-line" key={tip.id}><Coins size={12} /><span>A viewer sent <strong>{tip.amount} tokens</strong> to this room</span></div>)}</div>}
              <div className="chat-list">
                {chat.slice(-4).map((item, index) => <div className="chat-line" key={`${item.name}-${index}`}><span className="chat-dot" style={{ background: item.color }} /><span className="chat-name">{item.name}</span><span className="chat-text">{item.text}</span></div>)}
              </div>
              <div className="room-bottom">
                <div className="tip-bar"><div><span className="eyebrow">Send a little light</span><span className="tip-availability">{isAuthenticated ? `${walletQuery.data?.wallet.balance ?? "—"} tokens available` : "Sign in to tip this room"}</span></div><div className="tip-options">{[10, 25, 50].map((amount) => <button key={amount} onClick={() => sendTip(amount)} disabled={tipMutation.isPending}><Coins size={12} /> {amount}</button>)}</div></div>
                <div className="room-reactions"><button className={`reaction-button ${liked ? "is-liked" : ""}`} onClick={react}><Heart size={16} fill={liked ? "currentColor" : "none"} /> {reactionCount}</button><button className="reaction-button" onClick={() => showNotice("A little sparkle sent")}>✦</button><button className="reaction-button" onClick={() => showNotice("Wave sent to the room")}>◒</button></div><div className="chat-input-wrap"><input aria-label="Send a chat message" value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") sendMessage(); }} placeholder="Say something kind..." /><button onClick={sendMessage} aria-label="Send message"><Send size={15} /></button></div>
              </div>
            </aside>
          </section>

          <section className="browse-section">
            <div className="browse-heading"><div><p className="eyebrow">The live index</p><h2>Rooms worth a look</h2></div><div className="search-wrap"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search rooms, creators..." aria-label="Search rooms" />{query && <button onClick={() => setQuery("")} aria-label="Clear search"><X size={14} /></button>}</div></div>
            <div className="filter-row"><div className="category-filters">{categories.map((category) => <button key={category} onClick={() => setActiveCategory(category)} className={`filter-button ${activeCategory === category ? "is-selected" : ""}`}>{category}{category === "All rooms" && <span>{creators.length}</span>}</button>)}</div><button className="sort-button">For you <ChevronDown size={14} /></button></div>
            {filteredCreators.length === 0 ? <div className="empty-state"><WandSparkles size={24} /><strong>No rooms in this frequency yet.</strong><span>Try another search or explore all rooms.</span></div> : <div className="creator-grid">{filteredCreators.map((creator, index) => <article className={`creator-card ${activeCreatorId === creator.id ? "is-active" : ""}`} key={creator.id} onClick={() => setActiveCreatorId(creator.id)}>
              <div className="creator-art" style={{ background: `radial-gradient(circle at ${35 + (index % 3) * 24}% ${24 + (index % 2) * 18}%, ${creator.accent} 0 9%, transparent 31%), linear-gradient(${118 + index * 11}deg, ${creator.secondary}, #171924 75%)` }}><div className="mini-art-lines" /><span className="card-live"><i /> LIVE</span><button className="card-quick-action" onClick={(event) => { event.stopPropagation(); toggleFollow(creator.id); }} aria-label={`Follow ${creator.name}`}><Heart size={15} fill={following.includes(creator.id) ? "currentColor" : "none"} /></button><div className="creator-art-footer"><span>{creator.tag}</span><span><Users size={12} /> {creator.viewers}</span></div></div>
              <div className="creator-card-meta"><Avatar creator={creator} small /><div className="creator-card-copy"><strong>{creator.name}</strong><span>{creator.category} <span className="meta-dot">·</span> {creator.location}</span></div><SignalBars /></div>
            </article>)}</div>}
          </section>

          {user?.role === "admin" && <section className="admin-payid-panel">
            <div className="browse-heading"><div><p className="eyebrow accent-eyebrow"><ReceiptText size={12} /> Admin review</p><h2>PayID verification queue</h2></div><span className="admin-queue-count">{(adminPayidOrdersQuery.data?.items ?? []).filter(({ purchase }) => purchase.status === "pending").length} pending</span></div>
            <div className="admin-order-list">
              {adminPayidOrdersQuery.isLoading && <div className="admin-empty">Loading purchase orders…</div>}
              {!adminPayidOrdersQuery.isLoading && !(adminPayidOrdersQuery.data?.items ?? []).length && <div className="admin-empty">No PayID purchase orders on this page.</div>}
              {(adminPayidOrdersQuery.data?.items ?? []).map(({ purchase, userName, userEmail, submissions, audit }) => <div className="admin-order-row" key={purchase.id}>
                <div className="admin-order-main"><strong>{userName || userEmail || `User #${purchase.userId}`}</strong><span>{purchase.packId.toUpperCase()} · {purchase.tokenAmount.toLocaleString()} tokens · {formatAud(purchase.priceCents)}</span></div>
                <div className="admin-order-reference"><code>{purchase.referenceId}</code>{submissions?.[0] && <span className="evidence-badge">Evidence submitted</span>}</div><span className={`order-status ${purchase.status}`}>{purchase.status}</span>
                {purchase.status === "pending" && <div className="admin-order-actions"><button className="approve-button" disabled={claimPayidOrderMutation.isPending} onClick={() => claimPayidOrder(purchase.id)}>Claim for review</button></div>}
                {purchase.status === "under_review" && <div className="admin-order-actions"><button className="approve-button" disabled={reviewPayidOrderMutation.isPending || claimPayidOrderMutation.isPending} onClick={() => reviewPayidOrder(purchase.id, "approved")}>Approve</button><button className="reject-button" disabled={reviewPayidOrderMutation.isPending || claimPayidOrderMutation.isPending} onClick={() => reviewPayidOrder(purchase.id, "rejected")}>Reject</button></div>}
                {(submissions?.[0] || audit?.length) && <div className="admin-order-details">
                  {submissions?.[0] && <div className="evidence-summary"><span className="eyebrow">Transfer evidence</span><span>{formatAud(submissions[0].claimedAmountCents)} claimed{submissions[0].transferredAt ? ` · ${new Date(submissions[0].transferredAt).toLocaleString()}` : ""}</span>{submissions[0].senderName && <span>Sender: {submissions[0].senderName}</span>}{submissions[0].bankReference && <span>Bank reference: {submissions[0].bankReference}</span>}{submissions[0].evidenceNote && <span>Note: {submissions[0].evidenceNote}</span>}</div>}
                  {audit?.length ? <div className="audit-summary"><span className="eyebrow">Immutable review log</span>{audit.slice(0, 4).map((entry) => <span key={entry.id}>{entry.action} · {entry.beforeStatus} → {entry.afterStatus} · {new Date(entry.createdAt).toLocaleString()}{entry.note ? ` · ${entry.note}` : ""}</span>)}</div> : null}
                </div>}
              </div>)}
            </div>
            {(adminPayidOrdersQuery.data?.page ?? 1) > 1 || adminPayidOrdersQuery.data?.hasMore ? <div className="admin-pagination"><button className="secondary-modal-button" disabled={adminPage <= 1 || adminPayidOrdersQuery.isFetching} onClick={() => setAdminPage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {adminPayidOrdersQuery.data?.page ?? adminPage}</span><button className="secondary-modal-button" disabled={!adminPayidOrdersQuery.data?.hasMore || adminPayidOrdersQuery.isFetching} onClick={() => setAdminPage((page) => page + 1)}>Next</button></div> : null}
          </section>}

          <footer className="page-footer"><span className="footer-mark"><span className="brand-orbit small" /> lumen live</span><span>Made for the curious.</span><span className="footer-links">Community guidelines&nbsp;&nbsp; · &nbsp;&nbsp;Privacy&nbsp;&nbsp; · &nbsp;&nbsp;About</span></footer>
        </div>
      </main>

      {studioOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeLiveStudio(); }}>
        <section className="studio-modal" role="dialog" aria-modal="true" aria-labelledby="studio-title">
          {!broadcasting && <button className="modal-close" onClick={closeLiveStudio} aria-label="Close live studio"><X size={17} /></button>}
          <div className="modal-heading"><span className="eyebrow accent-eyebrow"><Radio size={12} /> Creator studio</span><h2 id="studio-title">Set your room <em>in motion.</em></h2><p>Preview your camera and microphone, set the room mood, and prepare your broadcast.</p></div>
          <div className="studio-preview-wrap">
            {mediaStreamReady ? <video ref={studioVideoRef} className="studio-preview" autoPlay muted playsInline /> : <div className="studio-placeholder"><Camera size={28} /><strong>Camera preview is off</strong><span>Allow access to check your framing before going live.</span><button className="studio-preview-button" onClick={startMediaPreview}>Enable camera &amp; microphone</button></div>}
            <div className="studio-preview-overlay"><span className={`studio-live-pill ${broadcasting ? "is-live" : ""}`}><i /> {broadcasting ? "LIVE ON THIS DEVICE" : "STUDIO PREVIEW"}</span><span className="studio-encryption-note">Browser media only</span></div>
          </div>
          <div className="studio-device-controls"><button className={`studio-device-button ${cameraEnabled ? "is-on" : "is-off"}`} onClick={toggleCamera} disabled={!mediaStreamReady}>{cameraEnabled ? <Camera size={15} /> : <VideoOff size={15} />} {cameraEnabled ? "Camera on" : "Camera off"}</button><button className={`studio-device-button ${microphoneEnabled ? "is-on" : "is-off"}`} onClick={toggleMicrophone} disabled={!mediaStreamReady}>{microphoneEnabled ? <Mic2 size={15} /> : <MicOff size={15} />} {microphoneEnabled ? "Mic on" : "Mic muted"}</button></div>
          <div className="studio-form"><label>Room title<input value={broadcastTitle} onChange={(event) => setBroadcastTitle(event.target.value)} maxLength={80} placeholder="What are you making tonight?" /></label><label>Category<select value={broadcastCategory} onChange={(event) => setBroadcastCategory(event.target.value)}>{categories.filter((category) => category !== "All rooms").map((category) => <option key={category}>{category}</option>)}</select></label></div>
          {studioError && <div className="studio-error"><CircleHelp size={15} /> {studioError}</div>}
          <div className="studio-actions">{broadcasting ? <button className="studio-stop-button" onClick={stopBroadcast}><Square size={15} /> End broadcast</button> : <button className="studio-go-button" onClick={startBroadcast} disabled={!mediaStreamReady}><Radio size={15} /> Go live</button>}<span className="studio-provider-note">Public multi-viewer delivery connects in the streaming-provider stage.</span></div>
        </section>
      </div>}

      {purchaseOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPurchaseOpen(false); }}>
        <section className="payid-modal" role="dialog" aria-modal="true" aria-labelledby="payid-title">
          <button className="modal-close" onClick={() => setPurchaseOpen(false)} aria-label="Close PayID purchase dialog"><X size={17} /></button>
          <div className="modal-heading"><span className="eyebrow accent-eyebrow"><Sparkles size={12} /> Token top-up</span><h2 id="payid-title">Buy tokens via PayID</h2><p>Choose a pack, transfer the exact amount, and include your unique reference. Tokens arrive after an admin verifies the transfer.</p></div>
          {!payidCatalogQuery.data?.recipient && <div className="payid-warning"><CircleHelp size={16} /><div><strong>PayID recipient not configured</strong><span>Purchases are temporarily unavailable until the Lumen PayID recipient is configured.</span></div></div>}
          {activePayidOrder ? <div className="active-order-card"><div className="order-card-top"><div><span className="eyebrow">Transfer order</span><strong>{activePayidOrder.tokenAmount.toLocaleString()} tokens · {formatAud(activePayidOrder.priceCents)}</strong></div><span className={`order-status ${activePayidOrder.status}`}>{activePayidOrder.status}</span></div><div className="reference-block"><span>Payment reference</span><code>{activePayidOrder.referenceId}</code></div><div className="transfer-steps"><strong>Transfer instructions</strong><span>1. Send {formatAud(activePayidOrder.priceCents)} to <b>{payidCatalogQuery.data?.recipient}</b>.</span><span>2. Use <b>{activePayidOrder.referenceId}</b> as the transfer description.</span><span>3. Keep this order pending while an admin verifies your transfer.</span></div><div className="evidence-form"><span className="eyebrow">Submit transfer evidence</span><p>Only provide details needed to help an admin reconcile the transfer. Never upload passwords or full account numbers.</p><div className="evidence-grid"><label>Sender name<input value={evidenceSenderName} onChange={(event) => setEvidenceSenderName(event.target.value)} maxLength={160} placeholder="Name on the transfer" /></label><label>Transfer date/time<input type="datetime-local" value={evidenceTransferredAt} onChange={(event) => setEvidenceTransferredAt(event.target.value)} /></label><label>Bank reference (redacted)<input value={evidenceBankReference} onChange={(event) => setEvidenceBankReference(event.target.value)} maxLength={64} placeholder="Last 4 or bank reference" /></label><label>Note<textarea value={evidenceNote} onChange={(event) => setEvidenceNote(event.target.value)} maxLength={2000} placeholder="Optional reconciliation note" /></label></div><button className="submit-evidence-button" disabled={submitPayidEvidenceMutation.isPending || activePayidOrder.status !== "pending"} onClick={submitPayidEvidence}>{submitPayidEvidenceMutation.isPending ? "Submitting…" : "Submit evidence for review"}</button></div><button className="secondary-modal-button" onClick={() => setActivePayidOrder(null)}>Choose another pack</button></div> : <div className="pack-grid">{(payidCatalogQuery.data?.packs ?? []).map((pack) => <button className="pack-card" key={pack.id} disabled={!payidCatalogQuery.data?.recipient || createPayidOrderMutation.isPending} onClick={() => createPayidOrder(pack.id)}><span className="pack-orbit"><Coins size={18} /></span><span className="pack-name">{pack.name}</span><strong>{pack.tokens.toLocaleString()}</strong><span className="pack-label">tokens</span><span className="pack-price">{formatAud(pack.priceCents)}</span></button>)}</div>}
          <div className="purchase-history"><div className="history-heading"><span className="eyebrow">Your PayID orders</span><span>{payidOrdersQuery.data?.length ?? 0}</span></div>{!(payidOrdersQuery.data ?? []).length ? <span className="history-empty">Your verified and pending orders will appear here.</span> : <div className="purchase-order-list">{(payidOrdersQuery.data ?? []).slice(0, 5).map((order) => <div className="purchase-order-row" key={order.id}><div><code>{order.referenceId}</code><span>{order.tokenAmount.toLocaleString()} tokens · {formatAud(order.priceCents)}</span></div><span className={`order-status ${order.status}`}>{order.status}</span></div>)}</div>}</div>
        </section>
      </div>}

      {notice && <div className="toast-notice"><Zap size={15} /> {notice}</div>}
    </div>
  );
}
