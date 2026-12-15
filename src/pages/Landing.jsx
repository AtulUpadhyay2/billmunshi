import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { handleDarkMode } from '@/store/layout';
import { Icon } from '@iconify/react';
import Seo from '@/components/Seo';
import BrandMark, { BrandWordmark } from '@/components/BrandMark';
import { CookieSettingsLink } from '@/components/cookies';
import { PAGE_SEO, buildFaqSchema } from '@/config/seo';
import { getApiUrl } from '@/config/api';
import { SupportChatLauncher } from '@/components/support/SupportChat';
import { WhatsAppLauncher } from '@/components/support/WhatsAppButton';

// The marketing page is a fixed dark canvas. It does not follow the app's
// light/dark class, so an unauthenticated visit still reads as one theme.
/* The headline types its way between the two ledgers it posts to.
   The visitor's own system is one of the two words, so the sentence is
   about them within a second of landing.

   Timings are deliberately slow enough to read: a word that erases
   before it has been taken in is just movement. Reduced motion gets the
   first word, held still — the hook stops scheduling anything at all,
   so nothing animates in the background either. */
const TYPED_WORDS = ['Tally.', 'Zoho Books.'];

const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

const useTypedWord = (words) => {
    const [reduced] = useState(prefersReducedMotion);
    const [wordIndex, setWordIndex] = useState(0);
    const [length, setLength] = useState(words[0].length);
    const [erasing, setErasing] = useState(false);

    useEffect(() => {
        if (reduced) return undefined;
        const word = words[wordIndex];
        let delay;
        if (!erasing && length < word.length) delay = 85;
        else if (!erasing) delay = 2200;
        else if (length > 0) delay = 45;
        else delay = 320;

        const timer = setTimeout(() => {
            if (!erasing && length < word.length) setLength(length + 1);
            else if (!erasing) setErasing(true);
            else if (length > 0) setLength(length - 1);
            else {
                setErasing(false);
                setWordIndex((wordIndex + 1) % words.length);
            }
        }, delay);
        return () => clearTimeout(timer);
    }, [reduced, words, wordIndex, length, erasing]);

    return reduced ? words[0] : words[wordIndex].slice(0, length);
};

const useRevealOnScroll = () => {
    useLayoutEffect(() => {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        if (reduced || typeof IntersectionObserver === 'undefined') return;

        document.documentElement.classList.add('reveal-ready');

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    entry.target.setAttribute('data-reveal', 'shown');
                    observer.unobserve(entry.target);
                });
            },
            { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
        );

        const observeAll = () => {
            document
                .querySelectorAll('[data-reveal]:not([data-reveal="shown"])')
                .forEach((el) => observer.observe(el));
        };
        observeAll();

        /* A section that is not in the DOM on the first pass was never
           observed, and an unobserved section keeps the opacity-0 the
           `reveal-ready` class gave it — invisible for good. The pricing
           block waits on a fetch, so it arrives after this effect has
           run and did exactly that. Watching for new nodes keeps the
           effect honest for anything else rendered late.

           Re-observing an element already being observed is a no-op, so
           running the sweep again on every mutation is safe. */
        const mutations = new MutationObserver(observeAll);
        mutations.observe(document.body, { childList: true, subtree: true });

        return () => {
            mutations.disconnect();
            observer.disconnect();
            document.documentElement.classList.remove('reveal-ready');
        };
    }, []);
};

const pageStyles = `
/* One accent, green, on a near-black ground. The client picked a finance
   theme whose energy comes from a single saturated green against a calm
   page; this keeps that idea and drops the stock photography for the
   product itself. */
.lp {
    --green: #00a866; --green-hi: #009459; --green-dim: #00794a;
    --green-wash: rgba(0,168,102,.10);
    --lp-bg: #ffffff; --lp-panel: #fafafa; --lp-raised: #f4f4f5;
    --lp-fg: #0a0a0a; --lp-muted: #5c5c5c; --lp-muted-2: #3f3f3f;
    --lp-line: rgba(10,10,10,.10); --lp-line-2: rgba(10,10,10,.16);
    --lp-ink-on-green: #ffffff;
    color-scheme: light;
}
.lp[data-lp-theme="dark"] {
    --green: #00c87a; --green-hi: #2ee295; --green-dim: #00a866;
    --green-wash: rgba(0,200,122,.12);
    --lp-bg: #0a0a0a; --lp-panel: #0e0e0e; --lp-raised: #141414;
    --lp-fg: #ffffff; --lp-muted: #888888; --lp-muted-2: #a1a1a1;
    --lp-line: rgba(255,255,255,.10); --lp-line-2: rgba(255,255,255,.16);
    --lp-ink-on-green: #06231a;
    color-scheme: dark;
}

/* A hairline grid, barely there — it gives the ground a surface.
   The accent pool that used to sit behind the hero is gone: the client
   asked for less gradient, and the product shot is the thing to look at. */
.lp-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(var(--lp-line) 1px, transparent 1px),
                      linear-gradient(90deg, var(--lp-line) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(70% 55% at 50% 0%, #000 0%, transparent 100%);
}
.lp-frame {
    background: var(--lp-panel);
    box-shadow: 0 30px 70px -45px rgba(0,0,0,.5), 0 0 0 1px var(--lp-line);
}
.lp[data-lp-theme="dark"] .lp-frame { box-shadow: 0 30px 70px -40px rgba(0,0,0,.9), 0 0 0 1px var(--lp-line); }
.lp-row { border-top: 1px solid var(--lp-line); }
.lp-bar { background: var(--green); }

/* Product screenshots. The image is the real interface, so the frame
   around it stays quiet: one hairline, one window bar, no glow. */
.lp-shot img { display: block; width: 100%; height: auto; }

.reveal-ready [data-reveal] { opacity: 0; transform: translateY(16px); }
.reveal-ready [data-reveal="shown"] {
    opacity: 1;
    transform: none;
    transition: opacity .7s cubic-bezier(.16,1,.3,1), transform .7s cubic-bezier(.16,1,.3,1);
}
@keyframes lp-caret { 0%, 45% { opacity: 1; } 55%, 100% { opacity: 0; } }
.lp-caret {
    display: inline-block; width: 2px; margin-left: 2px;
    background: var(--green); border-radius: 1px;
    height: 0.82em; vertical-align: -0.06em;
    animation: lp-caret 1.05s steps(1, end) infinite;
}
@media (prefers-reduced-motion: reduce) { .lp-caret { display: none; } }

@keyframes hero-in {
    from { opacity: 0; transform: translateY(14px); }
    to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: no-preference) {
    .hero-in { animation: hero-in .7s cubic-bezier(.16,1,.3,1) both; }
}
@media (prefers-reduced-motion: reduce) {
    .reveal-ready [data-reveal] { opacity: 1; transform: none; transition: none; }
}
`;

const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2ee295] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--lp-bg)]';

const primaryBtn = `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--green)] px-5 py-2.5 text-sm font-semibold text-[#06231a] shadow-[0_8px_26px_-10px_rgba(0,200,122,.7)] transition duration-200 hover:bg-[var(--green-hi)] active:scale-[0.98] ${focusRing}`;

const secondaryBtn = `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[var(--lp-line-2)] bg-transparent px-5 py-2.5 text-sm font-medium text-[var(--lp-fg)] transition duration-200 hover:border-[var(--green)]/50 hover:bg-[var(--lp-line)] active:scale-[0.98] ${focusRing}`;

const TOUR_VIDEO_ID = 'c9vTlfE_LqA';

/* The product tour, behind its own poster.
   YouTube's embed always paints its channel bar and a "Watch on YouTube"
   button over the player, and no embed parameter turns those off any
   more. So nothing of YouTube's is on the page until the visitor asks
   for the video: until then this is our poster and our play button, and
   the iframe is only mounted — already playing — once it is clicked. */
const ProductTour = () => {
    const [playing, setPlaying] = useState(false);

    if (playing) {
        return (
            <div className="relative aspect-video w-full bg-black">
                <iframe
                    src={`https://www.youtube-nocookie.com/embed/${TOUR_VIDEO_ID}?autoplay=1&rel=0&playsinline=1`}
                    title="Billmunshi product tour"
                    allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="absolute inset-0 h-full w-full border-0"
                />
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label="Play the Billmunshi product tour"
            className={`group relative block aspect-video w-full overflow-hidden bg-black ${focusRing}`}
        >
            <img
                src={`https://i.ytimg.com/vi/${TOUR_VIDEO_ID}/maxresdefault.jpg`}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
            />
            <span className="absolute inset-0 grid place-items-center bg-black/20 transition group-hover:bg-black/30">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-[var(--green)] text-[#06231a] shadow-[0_8px_26px_-10px_rgba(0,200,122,.7)] transition group-hover:scale-105">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="ml-1 h-7 w-7">
                        <path d="M8 5v14l11-7z" />
                    </svg>
                </span>
            </span>
        </button>
    );
};

/* A screenshot of the real product, in the theme the visitor is reading
   in — a dark console dropped onto a white page reads as a stock image,
   which is the opposite of the point. */
const AppShot = ({ base, theme, alt, priority = false, className = '' }) => {
    const file = `/shots/${base}${theme === 'light' ? '-light' : ''}`;
    return (
        <picture className={`lp-shot block ${className}`}>
            <source srcSet={`${file}.webp`} type="image/webp" />
            <img
                src={`${file}.png`}
                alt={alt}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={priority ? 'high' : 'auto'}
            />
        </picture>
    );
};

/* Window chrome, so a flat screenshot reads as an application rather
   than a picture pasted into the page. */
const BrowserFrame = ({ label, badge, children }) => (
    <figure className="lp-frame relative overflow-hidden rounded-xl">
        <div className="flex items-center gap-1.5 border-b border-[var(--lp-line)] px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--lp-line-2)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--lp-line-2)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--lp-line-2)]" />
            <span className="ml-3 truncate text-[11px] font-medium tracking-[0.08em] text-[var(--lp-muted)]">
                {label}
            </span>
            {badge ? (
                <span className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-full bg-[var(--green-wash)] px-2 py-0.5 text-[10px] font-semibold text-[var(--green-hi)] sm:inline-flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--green)]" />
                    {badge}
                </span>
            ) : null}
        </div>
        {children}
    </figure>
);

/* Zoho ships a mark; Tally does not publish one for third parties, so
   its tile carries the wordmark in the brand red instead of a guess at
   the logo. */
/* Both marks sit on the same white plate at the same optical size, so
   the pair reads as one row of logos rather than two mismatched chips.
   Brand colour survives on a white ground in either theme. */
const markPlate =
    'inline-flex h-14 items-center justify-center overflow-hidden rounded-lg border border-[var(--lp-line-2)] bg-white px-4';

const ZohoMark = ({ className = '' }) => (
    <span className={`${markPlate} ${className}`} aria-hidden="true">
        <Icon icon="simple-icons:zoho" className="text-[#E42527]" style={{ fontSize: '54px' }} />
    </span>
);

const TallyMark = ({ className = '' }) => (
    <span className={`${markPlate} ${className}`} aria-hidden="true">
        <span className="text-[23px] font-bold leading-none tracking-[-0.045em] text-[#CE1D23]">Tally</span>
    </span>
);

const NAV_LINKS = [
    { href: '#how-it-helps', label: 'Why Billmunshi' },
    { href: '#how-it-works', label: 'How it works' },
    { href: '#integrations', label: 'Integrations' },
    { href: '#pricing', label: 'Pricing' },
    { href: '#faq', label: 'FAQ' },
];

/* The footer offers the client app. The org-scoped help endpoint needs a
   token and an organization, and this page has neither, so it reads the
   public list of active releases. An empty list renders nothing: a
   download link that leads nowhere is worse than no link. */
/* The footer's icon row, all of it administered rather than written
   here: the Android build comes from the app releases, the rest from the
   social links table. Marketing adds a channel in the admin and it
   appears; nothing ships for it. Either request failing just means fewer
   icons — the footer is never broken by a dead marketing link. */
const SOCIAL_ICONS = {
    youtube: 'simple-icons:youtube',
    linkedin: 'simple-icons:linkedin',
    x: 'simple-icons:x',
    facebook: 'simple-icons:facebook',
    instagram: 'simple-icons:instagram',
    whatsapp: 'simple-icons:whatsapp',
};

const useFooterLinks = () => {
    const [links, setLinks] = useState([]);

    useEffect(() => {
        let cancelled = false;
        const json = (path) =>
            fetch(getApiUrl(path))
                .then((res) => (res.ok ? res.json() : []))
                .catch(() => []);

        Promise.all([json('/tally/app-downloads/'), json('/site/social-links/')]).then(
            ([apps, socials]) => {
                if (cancelled) return;
                const android = (Array.isArray(apps) ? apps : []).find(
                    (row) => row.platform === 'android' && row.url,
                );
                const rows = [];
                if (android) {
                    rows.push({
                        key: 'android',
                        icon: 'simple-icons:android',
                        url: android.url,
                        label: `Download the Billmunshi Android app (v${android.version})`,
                    });
                }
                (Array.isArray(socials) ? socials : []).forEach((row) => {
                    const icon = SOCIAL_ICONS[row.platform];
                    if (!icon || !row.url) return;
                    rows.push({
                        key: row.platform,
                        icon,
                        url: row.url,
                        label: `Billmunshi on ${row.label}`,
                    });
                });
                setLinks(rows);
            },
        );
        return () => {
            cancelled = true;
        };
    }, []);

    return links;
};


const PLANS_ENDPOINT = '/plans/public/';

const usePublicPlans = () => {
    const [plans, setPlans] = useState(null);

    useEffect(() => {
        let cancelled = false;
        fetch(getApiUrl(PLANS_ENDPOINT))
            .then((res) => (res.ok ? res.json() : null))
            .then((body) => {
                if (cancelled) return;
                const rows = Array.isArray(body) ? body : body?.results;
                setPlans(Array.isArray(rows) ? rows : []);
            })
            // An empty list, not a crash: the section hides itself rather
            // than showing prices nobody has published.
            .catch(() => !cancelled && setPlans([]));
        return () => {
            cancelled = true;
        };
    }, []);

    return plans;
};

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/* `features` is a JSON column, so it arrives as a list on some rows and
   as an object on others. Only strings are shown. */
const planFeatures = (features) => {
    if (Array.isArray(features)) return features.filter((item) => typeof item === 'string');
    if (features && typeof features === 'object') {
        return Object.values(features).filter((item) => typeof item === 'string');
    }
    return [];
};

const ThemeToggle = ({ theme, onToggle, className = '' }) => (
    <button
        type="button"
        onClick={onToggle}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--lp-line-2)] text-[var(--lp-muted)] transition hover:border-[var(--green)] hover:text-[var(--lp-fg)] ${focusRing} ${className}`}
    >
        <Icon icon={theme === 'dark' ? 'heroicons:sun' : 'heroicons:moon'} className="text-base" />
    </button>
);

const Landing = () => {
    const sentinelRef = useRef(null);
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [openFaq, setOpenFaq] = useState(0);
    /* One switch for the whole product. The landing page used to keep its
       own `lp-theme` key, so turning the page dark here and then signing
       in landed you on a light app. It now reads and writes the same
       store the rest of the application does. */
    const dispatch = useDispatch();
    const isDark = useSelector((state) => state.layout.darkMode);
    const theme = isDark ? 'dark' : 'light';
    const toggleTheme = () => dispatch(handleDarkMode(!isDark));

    useEffect(() => {
        const node = sentinelRef.current;
        if (!node || typeof IntersectionObserver === 'undefined') return undefined;
        const observer = new IntersectionObserver(
            ([entry]) => setScrolled(!entry.isIntersecting),
            { threshold: 0 },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    useRevealOnScroll();
    const typedWord = useTypedWord(TYPED_WORDS);
    const footerLinks = useFooterLinks();
    const plans = usePublicPlans();

    const stats = [
        { value: '70%', label: 'Hours saved in bill processing' },
        { value: '90%', label: 'Improved tax compliance' },
        { value: '99%', label: 'OCR accuracy' },
        { value: '24/7', label: 'Support' },
    ];

    const accountantPoints = [
        'Manage every client from one dashboard, with access you control.',
        'Fewer errors and less processing time, at a lower cost.',
        'Automation returns hours to the practice each week.',
        'Deliver more of the work, with less effort.',
    ];

    const ownerPoints = [
        'Share bills and expense receipts with your auditor.',
        'Keep e-bills on file, and print less paper.',
        'Upload a receipt as it arrives, so it does not go missing.',
        'Open the reports and stay on top of expenses.',
    ];

    const features = [
        { title: 'Best-in-class AI-powered OCR', description: 'Reads the vendor, the tax, and every line item on the bill.' },
        { title: 'Enterprise-grade security', description: 'Role-based access and encryption on the documents you upload.' },
        { title: 'Secure API key management', description: 'Keys for the tools you connect, kept in one place.' },
        { title: 'Save time', description: 'Cut manual data entry by up to 80%.' },
        { title: 'Reduce costs', description: 'Shorter workflows, and a lower cost to process each bill.' },
        { title: 'Better insights', description: 'Reports you can open while the month is still in progress.' },
    ];

    const steps = [
        { title: 'Upload', description: 'Drop a PDF, a photo, or an email attachment. We take it from there.' },
        { title: 'Verify', description: 'AI reads the vendor, the amounts, GST, and line items. You confirm before anything posts.' },
        { title: 'Sync', description: 'Send the voucher to Tally or Zoho Books, with a full audit trail.' },
    ];

    const integrations = [
        {
            name: 'Tally Prime & ERP 9',
            connector: 'Native XML connector',
            mark: <TallyMark />,
            points: [
                'Vouchers post over the Tally connector, not an import file',
                'Ledgers, stock items and cost centres matched to your masters',
                'TDS, reverse charge and round-off land on the correct side',
            ],
            footIcon: 'heroicons:computer-desktop',
            foot: 'Runs against the Tally on your own machine or server. Nothing is exported, and the company data never leaves your network.',
        },
        {
            name: 'Zoho Books',
            connector: 'Official API',
            mark: <ZohoMark />,
            points: [
                'Bills and expenses created straight in your organisation',
                'Chart of accounts and contacts stay in sync',
                'Tax rates and GST treatment carried over as entered',
            ],
            footIcon: 'heroicons:cloud',
            foot: 'Connect your Zoho organisation once. Bills appear there under the same contact and account you already use.',
        },
    ];

    const faqs = [
        {
            q: 'What is Billmunshi?',
            a: 'BM is a platform that helps automate bookkeeping tasks by capturing, processing and organising financial documents. It uses AI to extract data from receipts and bills, reducing the need for manual entry. BM integrates with widely used accounting software in India by both accountants and small businesses.',
        },
        {
            q: 'What kinds of businesses use Billmunshi?',
            a: "Billmunshi is designed for businesses of all sizes and industries. It's commonly used by retail, wholesale, hospitality, construction, and professional service businesses. Whether you handle a few transactions or thousands every month, Billmunshi grows with your business and adapts to your workload.",
        },
        {
            q: 'Which accounting software can Billmunshi integrate with?',
            a: 'Presently, BM integrates with Zoho Books and Tally.',
        },
        {
            q: 'What are the benefits of using Billmunshi for accounting firms?',
            a: 'Billmunshi helps accountants save time and work more efficiently. By automating routine admin and reducing manual data entry, it frees up your time to serve more clients, focus on higher-value advisory work, or simply enjoy a better work-life balance, with fewer late nights.',
        },
        {
            q: 'How secure is the financial data on Billmunshi?',
            a: 'Your financial data is safe with Billmunshi. We use strong encryption to protect your information and follow industry best practices for data security. All documents on Billmunshi are handled in line with GDPR and ISO standards, so your data remains secure and compliant at all times.',
        },
        {
            q: 'How do I get started?',
            a: 'You just need to submit a request here and our team will happily help you set up your account, and get your team up to speed.',
            link: { href: '/book-demo', label: 'here' },
        },
        {
            q: 'Can I grant access of my Billmunshi account to people outside my organization?',
            a: 'Yes. You can securely invite people outside your organization such as your accountant, consultant, or business partner to your Billmunshi account. You stay in control by choosing what they can see or edit through customizable access levels.',
        },
        {
            q: 'Can I manage my clients from my account?',
            a: "Yes. You can manage multiple clients from a single Billmunshi account. Easily keep each client's documents and data separate, control user access, and monitor activity, all from one dashboard.",
        },
        {
            q: 'Is Billmunshi suitable for multi-user environment?',
            a: "Yes, Billmunshi works well for teams. Multiple users can upload and manage documents at the same time. You can easily control each user's access and keep track of who has submitted what.",
        },
    ];

    return (
        <div data-lp-theme={theme} className="lp min-h-screen bg-[var(--lp-bg)] text-[var(--lp-fg)] antialiased [font-family:Geist,ui-sans-serif,system-ui,sans-serif]">
            <Seo {...PAGE_SEO.home} schemas={[buildFaqSchema(faqs)]} />
            <style>{pageStyles}</style>

            <a
                href="#content"
                className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--lp-ink-on-green)] ${focusRing}`}
            >
                Skip to content
            </a>

            <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />

            <header
                className={`sticky top-0 z-40 border-b border-[var(--lp-line)] backdrop-blur-md transition-colors duration-200 ${
                    scrolled ? 'bg-[var(--lp-bg)]' : 'bg-[var(--lp-bg)]/80'
                }`}
            >
                <nav aria-label="Primary" className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
                    <Link to="/" className={`flex items-center gap-2.5 rounded-full ${focusRing}`}>
                        <BrandMark className="h-9 w-9" />
                        <BrandWordmark className="text-[15px] tracking-[-0.03em] text-[var(--lp-fg)]" />
                    </Link>

                    <div className="hidden items-center gap-1 lg:flex">
                        {NAV_LINKS.map((item) => (
                            <a
                                key={item.href}
                                href={item.href}
                                className={`rounded-full px-3 py-2 text-sm text-[var(--lp-muted)] transition hover:text-[var(--lp-fg)] ${focusRing}`}
                            >
                                {item.label}
                            </a>
                        ))}
                        <span className="mx-2 h-5 w-px bg-[var(--lp-line)]" aria-hidden="true" />
                        <ThemeToggle theme={theme} onToggle={toggleTheme} />
                        <Link to="/auth/login" className={`rounded-full px-3 py-2 text-sm text-[var(--lp-muted)] transition hover:text-[var(--lp-fg)] ${focusRing}`}>
                            Sign In
                        </Link>
                        <Link to="/auth/register" className={`${primaryBtn} ml-1 px-4 py-2`}>
                            Start for Free
                        </Link>
                    </div>

                    <div className="flex items-center gap-2 lg:hidden">
                    <ThemeToggle theme={theme} onToggle={toggleTheme} />
                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen((open) => !open)}
                        aria-expanded={mobileMenuOpen}
                        aria-controls="mobile-nav"
                        className={`rounded-full p-2 text-[var(--lp-fg)] hover:bg-[var(--lp-line)] ${focusRing}`}
                    >
                        <Icon icon={mobileMenuOpen ? 'heroicons:x-mark' : 'heroicons:bars-3'} className="text-2xl" />
                        <span className="sr-only">Toggle menu</span>
                    </button>
                    </div>
                </nav>

                {mobileMenuOpen && (
                    <div id="mobile-nav" className="border-t border-[var(--lp-line)] bg-[var(--lp-bg)] px-4 py-4 lg:hidden">
                        <div className="flex flex-col gap-1 pb-3">
                            {NAV_LINKS.map((item) => (
                                <a
                                    key={item.href}
                                    href={item.href}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className={`rounded-lg px-3 py-2.5 text-sm text-[var(--lp-muted-2)] transition hover:bg-[var(--lp-line)] hover:text-[var(--lp-fg)] ${focusRing}`}
                                >
                                    {item.label}
                                </a>
                            ))}
                        </div>
                        <div className="flex flex-col gap-2 border-t border-[var(--lp-line)] pt-3">
                            <Link to="/book-demo" onClick={() => setMobileMenuOpen(false)} className={`${secondaryBtn} w-full`}>
                                Book Your Demo
                            </Link>
                            <Link to="/auth/login" onClick={() => setMobileMenuOpen(false)} className={`${secondaryBtn} w-full`}>
                                Sign In
                            </Link>
                            <Link to="/auth/register" onClick={() => setMobileMenuOpen(false)} className={`${primaryBtn} w-full`}>
                                Start for Free
                            </Link>
                        </div>
                    </div>
                )}
            </header>

            <div id="content" tabIndex={-1} className="outline-none">
                <section className="relative">
                    <div className="lp-grid" aria-hidden="true" />
                    <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 lg:pb-20 lg:pt-20">
                    <div className="mx-auto max-w-3xl text-center">
                        <span
                            className="hero-in inline-flex items-center gap-2 rounded-full border border-[var(--green)]/25 bg-[var(--green-wash)] px-3 py-1 text-[11px] font-semibold tracking-[0.1em] text-[var(--green-hi)]"
                            style={{ animationDelay: '0ms' }}
                        >
                            FROM BILL TO VOUCHER IN SECONDS
                        </span>
                        <h1
                            className="hero-in mt-5 text-balance text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.045em] text-[var(--lp-fg)] sm:text-6xl lg:text-[4rem]"
                            style={{ animationDelay: '40ms' }}
                            aria-label="Stop typing bills into Tally and Zoho Books."
                        >
                            <span aria-hidden="true">
                                Stop typing bills into{' '}
                                {/* The box is held at the width of the longest word so the
                                    line above never reflows while the letters arrive. */}
                                <span className="relative grid justify-items-center align-bottom sm:inline-grid">
                                    <span className="invisible col-start-1 row-start-1" aria-hidden="true">
                                        {TYPED_WORDS.reduce((a, b) => (b.length > a.length ? b : a))}
                                    </span>
                                    <span className="col-start-1 row-start-1 justify-self-center whitespace-nowrap text-[var(--green)] sm:justify-self-start">
                                        {typedWord}
                                        <i className="lp-caret" />
                                    </span>
                                </span>
                            </span>
                        </h1>
                        <p
                            className="hero-in mx-auto mt-6 max-w-[52ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg"
                            style={{ animationDelay: '120ms' }}
                        >
                            Upload a purchase, expense, sales, payment or receipt bill. Billmunshi reads it,
                            matches the party and the ledger, shows you what it found, and posts the voucher
                            to Tally or Zoho Books once you approve it.
                        </p>
                        <div className="hero-in mt-8 flex flex-col justify-center gap-3 sm:flex-row" style={{ animationDelay: '200ms' }}>
                            <Link to="/auth/register" className={`${primaryBtn} w-full sm:w-auto`}>
                                Start for Free
                            </Link>
                            <Link to="/book-demo" className={`${secondaryBtn} w-full sm:w-auto`}>
                                Book Your Demo
                            </Link>
                        </div>
                        <p className="hero-in mt-5 text-[13px] text-[var(--lp-muted)]" style={{ animationDelay: '240ms' }}>
                            No credit card. GST, TDS and reverse charge handled. Data stays in India.
                        </p>
                    </div>

                    <div className="hero-in mt-14" style={{ animationDelay: '300ms' }}>
                        <BrowserFrame label="DASHBOARD" badge="Live">
                            <AppShot
                                base="app-dashboard"
                                theme={theme}
                                priority
                                alt="The Billmunshi dashboard: purchase, journal, payment, sales and receipt vouchers with their sync status, the GST input and output position, and the vouchers waiting on a person."
                            />
                        </BrowserFrame>
                        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
                            <span className="basis-full text-center text-[11px] font-semibold tracking-[0.14em] text-[var(--lp-muted)] sm:basis-auto">
                                POSTS DIRECTLY INTO
                            </span>
                            <TallyMark />
                            <ZohoMark />
                        </div>
                    </div>
                    </div>
                </section>

                <section aria-label="Results" className="border-y border-[var(--lp-line)]">
                    <dl className="mx-auto grid max-w-6xl grid-cols-2 lg:grid-cols-4">
                        {stats.map((stat, index) => (
                            <div
                                key={stat.label}
                                className={`px-5 py-7 sm:px-6 sm:py-8 ${
                                    index % 2 === 1 ? 'border-l border-[var(--lp-line)]' : ''
                                } ${index >= 2 ? 'border-t border-[var(--lp-line)] lg:border-t-0' : ''} ${
                                    index === 2 ? 'lg:border-l lg:border-[var(--lp-line)]' : ''
                                }`}
                            >
                                <dt className="text-3xl font-semibold tabular-nums tracking-[-0.04em] text-[var(--green-hi)] sm:text-4xl">
                                    {stat.value}
                                </dt>
                                <dd className="mt-2 text-sm leading-snug text-[var(--lp-muted)]">{stat.label}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section id="product-video" data-reveal className="border-b border-[var(--lp-line)]">
                    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                        <h2 className="text-balance text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">
                            See it work
                        </h2>
                        <div className="mt-10">
                            <BrowserFrame label="PRODUCT TOUR">
                                <ProductTour />
                            </BrowserFrame>
                        </div>
                    </div>
                </section>

                <section id="how-it-helps" data-reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                    <h2 className="max-w-xl text-balance text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">
                        How it helps
                    </h2>
                    <p className="mt-4 max-w-[48ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg">
                        Accountants run every client from one desk. Owners send the bills in without printing a stack.
                    </p>
                    <div className="mt-12 grid gap-5 md:grid-cols-2">
                        {[
                            { title: 'For accountants', note: 'Run the practice', icon: 'heroicons:building-office-2', points: accountantPoints },
                            { title: 'For business owners', note: 'Send bills in', icon: 'heroicons:receipt-percent', points: ownerPoints },
                        ].map((group) => (
                            <div
                                key={group.title}
                                className="rounded-xl border border-[var(--lp-line)] bg-[var(--lp-panel)] p-6 transition-colors hover:border-[var(--green)]/40 sm:p-8"
                            >
                                <div className="flex items-center gap-3">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--green)]/30 bg-[var(--green-wash)] text-[var(--green)]">
                                        <Icon icon={group.icon} className="text-lg" />
                                    </span>
                                    <div>
                                        <h3 className="text-lg font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">{group.title}</h3>
                                        <p className="text-[13px] text-[var(--green)]">{group.note}</p>
                                    </div>
                                </div>
                                <ul className="mt-6 space-y-3.5">
                                    {group.points.map((point) => (
                                        <li key={point} className="flex gap-3 text-[15px] leading-relaxed text-[var(--lp-muted-2)]">
                                            <Icon
                                                icon="heroicons:check-circle"
                                                className="mt-0.5 shrink-0 text-base text-[var(--green)]"
                                            />
                                            <span>{point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </section>

                <section id="how-it-works" data-reveal className="border-y border-[var(--lp-line)]">
                    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                        <h2 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">Three steps</h2>
                        <p className="mt-4 max-w-[42ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg">
                            Upload the bill, confirm what was read, and send it to the ledger.
                        </p>
                        <ol className="mt-12 grid overflow-hidden rounded-xl border border-[var(--lp-line)] md:grid-cols-3 md:divide-x md:divide-[var(--lp-line)]">
                            {steps.map((step, index) => (
                                <li
                                    key={step.title}
                                    className="group relative border-t border-[var(--lp-line)] p-6 transition-colors first:border-t-0 hover:bg-[var(--lp-panel)] md:border-t-0 md:p-8"
                                >
                                    <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[var(--green)]">
                                        {String(index + 1).padStart(2, '0')}
                                    </span>
                                    <h3 className="mt-3 text-lg font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">{step.title}</h3>
                                    <p className="mt-3 text-sm leading-relaxed text-[var(--lp-muted)]">{step.description}</p>
                                    <span className="absolute inset-x-0 bottom-0 h-px scale-x-0 bg-[var(--green)] transition-transform duration-300 group-hover:scale-x-100" />
                                </li>
                            ))}
                        </ol>

                        <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
                            <div className="lg:col-span-7">
                                <BrowserFrame label="PURCHASE VOUCHER · VERIFY" badge="Step 02">
                                    <AppShot
                                        base="app-billdetail"
                                        theme={theme}
                                        alt="The verify screen for a purchase voucher: the party, invoice number, bill and due date, place of supply, currency, and the line items with the purchase ledger each one posts to."
                                    />
                                </BrowserFrame>
                            </div>
                            <div className="lg:col-span-5">
                                <h3 className="text-xl font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">
                                    Everything the bill said, next to the bill
                                </h3>
                                <p className="mt-4 text-[15px] leading-relaxed text-[var(--lp-muted)]">
                                    The scan sits beside this panel while you check the reading. Party, invoice number,
                                    dates, place of supply, line items and the ledger each line posts to — all
                                    editable, all remembered the next time that vendor sends a bill.
                                </p>
                                <ul className="mt-6 space-y-3 text-[15px] leading-relaxed text-[var(--lp-muted-2)]">
                                    {[
                                        'CGST, SGST, IGST and cess split out line by line',
                                        'TDS, reverse charge, freight, discount and round-off',
                                        'Anything that looks wrong is flagged before it posts',
                                    ].map((point) => (
                                        <li key={point} className="flex gap-3">
                                            <Icon icon="heroicons:check-circle" className="mt-0.5 shrink-0 text-base text-[var(--green)]" />
                                            <span>{point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>
                </section>

                <section data-reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                    <h2 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">About Billmunshi</h2>
                    <p className="mt-4 max-w-[46ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg">
                        The manual entry goes away. What lands in the books is the record you already checked.
                    </p>
                    <div className="mt-12 grid gap-px overflow-hidden rounded-lg bg-[var(--lp-line)] sm:grid-cols-2 lg:grid-cols-3">
                        {features.map((feature) => (
                            <article
                                key={feature.title}
                                className="bg-[var(--lp-bg)] p-6 transition-colors hover:bg-[var(--lp-raised)]"
                            >
                                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--green-wash)] text-[var(--green-hi)]">
                                    <Icon icon="heroicons:check" className="text-sm" />
                                </span>
                                <h3 className="mt-4 text-base font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">{feature.title}</h3>
                                <p className="mt-2 text-sm leading-relaxed text-[var(--lp-muted)]">{feature.description}</p>
                            </article>
                        ))}
                    </div>

                    <div className="mt-12">
                        <BrowserFrame label="PURCHASE VOUCHERS" badge="One queue">
                            <AppShot
                                base="app-billlist"
                                theme={theme}
                                alt="The purchase voucher list: every uploaded bill with its status — analysed, verified and pending sync, or sync pending in Tally — and the next action on each row."
                            />
                        </BrowserFrame>
                        <p className="mt-4 max-w-[62ch] text-sm leading-relaxed text-[var(--lp-muted)]">
                            One queue per voucher type. You can see at a glance what has been read, what is
                            waiting on a decision, and what has already reached the books.
                        </p>
                    </div>
                </section>

                <section id="integrations" data-reveal className="border-y border-[var(--lp-line)]">
                    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
                            <div className="lg:col-span-7">
                                <h2 className="text-balance text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">
                                    Works with the books you already keep
                                </h2>
                                <p className="mt-4 max-w-[52ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg">
                                    No CSV in the middle, no re-keying at month end. A voucher you approved here
                                    lands in Tally or Zoho Books the way your accountant would have entered it.
                                </p>
                            </div>
                            <div className="lg:col-span-5">
                                <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--lp-muted)]">
                                    EVERY VOUCHER TYPE
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {['Purchase', 'Sales', 'Expense', 'Journal', 'Payment', 'Receipt'].map((type) => (
                                        <span
                                            key={type}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--lp-line-2)] px-3 py-1 text-[13px] text-[var(--lp-muted-2)]"
                                        >
                                            <Icon icon="heroicons:check" className="text-[13px] text-[var(--green)]" />
                                            {type}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="mt-12 grid gap-5 lg:grid-cols-2">
                            {integrations.map((integration) => (
                                <article
                                    key={integration.name}
                                    className="flex flex-col rounded-xl border border-[var(--lp-line)] bg-[var(--lp-panel)] p-6 transition-colors hover:border-[var(--green)]/40 sm:p-8"
                                >
                                    <div className="flex items-center gap-4">
                                        {integration.mark}
                                        <div className="min-w-0">
                                            <h3 className="text-lg font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">
                                                {integration.name}
                                            </h3>
                                            <p className="text-sm text-[var(--green-hi)]">{integration.connector}</p>
                                        </div>
                                    </div>

                                    <ul className="mt-6 flex-1 space-y-3 text-sm leading-relaxed text-[var(--lp-muted-2)]">
                                        {integration.points.map((point) => (
                                            <li key={point} className="flex gap-3">
                                                <Icon icon="heroicons:check-circle" className="mt-0.5 shrink-0 text-base text-[var(--green)]" />
                                                <span>{point}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    <p className="mt-7 flex items-start gap-2.5 border-t border-[var(--lp-line)] pt-5 text-[13px] leading-relaxed text-[var(--lp-muted)]">
                                        <Icon icon={integration.footIcon} className="mt-0.5 shrink-0 text-sm text-[var(--green)]" />
                                        <span>{integration.foot}</span>
                                    </p>
                                </article>
                            ))}
                        </div>

                        <dl className="mt-5 grid gap-px overflow-hidden rounded-lg bg-[var(--lp-line)] sm:grid-cols-3">
                            {[
                                ['heroicons:bolt', 'Posts on approval', 'The entry leaves the moment you say it is right — not in a nightly batch.'],
                                ['heroicons:squares-2x2', 'Your masters, not ours', 'Parties, ledgers and stock items are matched to the ones already in your books.'],
                                ['heroicons:lock-closed', 'Encrypted both ways', 'Credentials stay in your account. Nothing is written without your approval.'],
                            ].map(([icon, title, body]) => (
                                <div key={title} className="bg-[var(--lp-bg)] p-5 sm:p-6">
                                    <Icon icon={icon} className="text-lg text-[var(--green)]" />
                                    <dt className="mt-3 text-[15px] font-semibold tracking-[-0.02em] text-[var(--lp-fg)]">{title}</dt>
                                    <dd className="mt-1.5 text-sm leading-relaxed text-[var(--lp-muted)]">{body}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </section>

                {/* Nothing until the plans arrive. A "Pricing" heading over
                    an empty row says the product has no prices, which is
                    worse than the section not being there yet. */}
                {plans?.length > 0 && (
                <section id="pricing" data-reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                    <h2 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">Pricing</h2>
                    <p className="mt-4 max-w-[48ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)] sm:text-lg">
                        Priced on the bills you actually process and the people who need an account.
                        Start on the trial; move up when the volume asks for it.
                    </p>

                    <div className="mt-12 grid gap-5 lg:grid-cols-3">
                        {plans.map((plan, index) => {
                            /* The middle card is the one most firms land on, so it
                               carries the only filled button in the row. */
                            const recommended = plans.length === 3 && index === 1;
                            const free = Number(plan.price) === 0;
                            const cadence = free
                                ? `for ${plan.trial_days || 30} days`
                                : plan.billing_cycle === 'YEARLY'
                                  ? '/year'
                                  : '/month';
                            /* A paid plan is bought from inside the
                               product — the checkout needs an organisation
                               to bill and a signed-in user to bill it to.
                               Registration is the first step either way;
                               the trial starts there and Plan & billing is
                               where it is upgraded. */
                            const cta = free
                                ? { to: '/auth/register', label: 'Start for Free' }
                                : { to: '/auth/register', label: 'Get started' };
                            return (
                                <article
                                    key={plan.code || plan.name}
                                    className={`flex flex-col rounded-xl border bg-[var(--lp-panel)] p-6 transition-colors sm:p-8 ${
                                        recommended
                                            ? 'border-[var(--green)]/50'
                                            : 'border-[var(--lp-line)] hover:border-[var(--green)]/40'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <h3 className="text-lg font-semibold tracking-[-0.03em] text-[var(--lp-fg)]">
                                            {plan.name}
                                        </h3>
                                        {recommended && (
                                            <span className="shrink-0 rounded-full bg-[var(--green-wash)] px-2.5 py-1 text-[10px] font-semibold tracking-[0.1em] text-[var(--green-hi)]">
                                                MOST POPULAR
                                            </span>
                                        )}
                                    </div>

                                    <p className="mt-2 min-h-[2.75rem] text-sm leading-relaxed text-[var(--lp-muted)]">
                                        {plan.description}
                                    </p>

                                    <p className="mt-6 flex items-baseline gap-1.5">
                                        <span className="text-4xl font-semibold tabular-nums tracking-[-0.04em] text-[var(--lp-fg)]">
                                            ₹{inr.format(Number(plan.price) || 0)}
                                        </span>
                                        <span className="text-sm text-[var(--lp-muted)]">{cadence}</span>
                                    </p>

                                    <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-[var(--lp-line)]">
                                        {[
                                            [plan.monthly_bill_quota, free ? 'bills' : 'bills / month'],
                                            [plan.max_users, 'users'],
                                        ].map(([value, label]) => (
                                            <div key={label} className="bg-[var(--lp-bg)] px-4 py-3">
                                                <dt className="text-xl font-semibold tabular-nums tracking-[-0.03em] text-[var(--green-hi)]">
                                                    {value == null ? '—' : inr.format(Number(value))}
                                                </dt>
                                                <dd className="mt-0.5 text-[13px] text-[var(--lp-muted)]">{label}</dd>
                                            </div>
                                        ))}
                                    </dl>

                                    <ul className="mt-6 flex-1 space-y-3 text-sm leading-relaxed text-[var(--lp-muted-2)]">
                                        {planFeatures(plan.features).map((feature) => (
                                            <li key={feature} className="flex gap-3">
                                                <Icon
                                                    icon="heroicons:check-circle"
                                                    className="mt-0.5 shrink-0 text-base text-[var(--green)]"
                                                />
                                                <span>{feature}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    <Link
                                        to={cta.to}
                                        className={`${recommended ? primaryBtn : secondaryBtn} mt-8 w-full`}
                                    >
                                        {cta.label}
                                    </Link>
                                </article>
                            );
                        })}
                    </div>

                    <p className="mt-6 text-[13px] text-[var(--lp-muted)]">
                        Prices in INR, exclusive of GST. No credit card for the trial.
                    </p>
                </section>
                )}

                <section data-reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                    {/* The closing ask was left-aligned in a half-empty row,
                        which read as another body section rather than the end
                        of the page. It is now a band: centred, on the accent,
                        with nothing else competing for the eye. */}
                    <div className="relative overflow-hidden rounded-2xl border border-[var(--green)]/30 bg-[var(--green-wash)] px-6 py-14 text-center sm:px-10 sm:py-16">
                        <div className="relative mx-auto max-w-2xl">
                            <h2 className="text-balance text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">
                                Ready to post the next bill without typing it.
                            </h2>
                            <p className="mx-auto mt-4 max-w-[46ch] text-pretty text-base leading-relaxed text-[var(--lp-muted-2)] sm:text-lg">
                                Set up the firm, invite the client, and send entries to Tally or Zoho Books.
                            </p>
                            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                                <Link to="/auth/register" className={`${primaryBtn} w-full sm:w-auto`}>
                                    Start for Free
                                </Link>
                                <Link to="/book-demo" className={`${secondaryBtn} w-full sm:w-auto`}>
                                    Book Your Demo
                                </Link>
                            </div>
                            <p className="mt-5 text-sm text-[var(--lp-muted)]">No credit card required. Cancel anytime.</p>
                        </div>
                    </div>
                </section>

                <section id="faq" data-reveal className="border-t border-[var(--lp-line)]">
                    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12 lg:gap-16">
                        <div className="lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
                            <h2 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--lp-fg)] sm:text-4xl">FAQs</h2>
                            <p className="mt-4 max-w-[32ch] text-pretty text-base leading-relaxed text-[var(--lp-muted)]">
                                Short answers to the questions firms ask before they switch.
                            </p>
                        </div>
                        <div className="lg:col-span-8">
                            <div className="divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
                                {faqs.map((faq, index) => {
                                    const open = openFaq === index;
                                    return (
                                        <div key={faq.q}>
                                            <button
                                                type="button"
                                                aria-expanded={open}
                                                onClick={() => setOpenFaq(open ? null : index)}
                                                className={`flex w-full items-start justify-between gap-6 py-5 text-left ${focusRing}`}
                                            >
                                                <span className="text-[15px] font-medium text-[var(--lp-fg)]">{faq.q}</span>
                                                <Icon
                                                    icon={open ? 'heroicons:minus' : 'heroicons:plus'}
                                                    className="mt-0.5 shrink-0 text-base text-[var(--lp-muted)]"
                                                />
                                            </button>
                                            <div className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                                                <div className="overflow-hidden" aria-hidden={!open}>
                                                    <p className="max-w-[65ch] pb-5 text-[15px] leading-relaxed text-[var(--lp-muted)]">
                                                        {faq.link ? (
                                                            <>
                                                                {faq.a.split(faq.link.label)[0]}
                                                                <Link
                                                                    to={faq.link.href}
                                                                    className="text-[var(--lp-fg)] underline decoration-white/30 underline-offset-4 hover:decoration-white"
                                                                >
                                                                    {faq.link.label}
                                                                </Link>
                                                                {faq.a.split(faq.link.label)[1]}
                                                            </>
                                                        ) : (
                                                            faq.a
                                                        )}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </section>
            </div>

            <footer className="border-t border-[var(--lp-line)] bg-[var(--lp-bg)]">
                <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
                    <div className="grid grid-cols-2 gap-10 border-b border-[var(--lp-line)] pb-10 md:grid-cols-12">
                        <div className="col-span-2 md:col-span-5">
                            <Link to="/" className={`inline-flex items-center gap-2.5 rounded-full ${focusRing}`}>
                                <BrandMark className="h-9 w-9" />
                                <BrandWordmark className="text-[15px] tracking-[-0.03em] text-[var(--lp-fg)]" />
                            </Link>
                            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--lp-muted)]">
                                Bill capture and accounting entries, with the accuracy your books need.
                            </p>
                            {footerLinks.length > 0 && (
                                <div className="mt-5 flex flex-wrap items-center gap-2">
                                    {footerLinks.map((link) => (
                                        <a
                                            key={link.key}
                                            href={link.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            aria-label={link.label}
                                            title={link.label}
                                            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--lp-line-2)] text-[var(--lp-muted-2)] transition hover:border-[var(--green)] hover:text-[var(--lp-fg)] ${focusRing}`}
                                        >
                                            <Icon icon={link.icon} className="text-lg" />
                                        </a>
                                    ))}
                                </div>
                            )}
                            <a href="mailto:support@billmunshi.com" className={`mt-5 inline-flex items-center gap-2 text-sm text-[var(--lp-muted-2)] transition hover:text-[var(--lp-fg)] ${focusRing}`}>
                                <Icon icon="heroicons:envelope" className="text-base" />
                                support@billmunshi.com
                            </a>
                        </div>
                        <div className="md:col-span-3">
                            <h2 className="text-sm font-medium text-[var(--lp-fg)]">Product</h2>
                            <ul className="mt-4 space-y-2.5 text-sm text-[var(--lp-muted)]">
                                <li><Link to="/book-demo" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Book Your Demo</Link></li>
                                <li><Link to="/auth/register" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Start for Free</Link></li>
                                <li><Link to="/auth/login" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Sign In</Link></li>
                            </ul>
                        </div>
                        <div className="md:col-span-2">
                            <h2 className="text-sm font-medium text-[var(--lp-fg)]">Company</h2>
                            <ul className="mt-4 space-y-2.5 text-sm text-[var(--lp-muted)]">
                                <li><Link to="/" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>About</Link></li>
                            </ul>
                        </div>
                        <div className="md:col-span-2">
                            <h2 className="text-sm font-medium text-[var(--lp-fg)]">Legal</h2>
                            <ul className="mt-4 space-y-2.5 text-sm text-[var(--lp-muted)]">
                                <li><Link to="/terms" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Terms of Service</Link></li>
                                <li><Link to="/privacy-policy" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Privacy Policy</Link></li>
                                <li><Link to="/cookie-policy" className={`transition hover:text-[var(--lp-fg)] ${focusRing}`}>Cookie Policy</Link></li>
                                <li><CookieSettingsLink className={`transition hover:text-[var(--lp-fg)] ${focusRing}`} /></li>
                            </ul>
                        </div>
                    </div>
                    <div className="flex flex-col gap-2 pt-6 text-xs text-[var(--lp-muted)] sm:flex-row sm:items-center sm:justify-between">
                        <p>© {new Date().getFullYear()} Billmunshi. All rights reserved.</p>
                        <p>Hosted in India.</p>
                    </div>
                </div>
            </footer>

            <SupportChatLauncher />
            <WhatsAppLauncher />
        </div>
    );
};

export default Landing;
