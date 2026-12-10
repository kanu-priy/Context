import React from 'react';

/**
 * Signature Context botanical emblem: circular forest/mint badge with crisp sprout leaf.
 */
export const ContextLeafLogo: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    className="context-leaf-logo"
  >
    <defs>
      <linearGradient id="ctxLeafBg" x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#35795A" />
        <stop offset="100%" stopColor="#1B4834" />
      </linearGradient>
    </defs>
    <circle cx="18" cy="18" r="17" fill="url(#ctxLeafBg)" />
    <path
      d="M12.5 25.5C12.5 25.5 13 18.5 17.5 14C20.5 11 25.5 10.5 25.5 10.5C25.5 10.5 25 15.5 22 18.5C17.5 23 12.5 25.5 12.5 25.5Z"
      stroke="#FBF8F3"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="rgba(251, 248, 243, 0.16)"
    />
    <path
      d="M12.5 25.5C12.5 25.5 11.2 19.8 14 15.8"
      stroke="#FBF8F3"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M10.2 14.5C11.4 13.8 13.8 14.2 14.6 15.8C13.2 16.7 11 16.2 10.2 14.5Z"
      fill="#FBF8F3"
    />
  </svg>
);

/**
 * Animated friendly Context companion holding a floating browser tab card with orbiting ribbon & sparkles.
 */
export const OnboardingCompanionIllustration: React.FC = () => (
  <svg
    viewBox="0 0 300 280"
    fill="none"
    aria-hidden="true"
    className="illus-onboarding"
  >
    <ellipse cx="165" cy="148" rx="112" ry="96" fill="var(--illus-blob-sage)" />
    <path
      d="M32 238C78 198 144 196 196 222C236 242 268 230 286 212V264H32V238Z"
      fill="var(--illus-hill-light)"
    />
    <path
      d="M18 258C68 228 138 226 202 252C238 266 270 258 292 246V276H18V258Z"
      fill="var(--illus-hill-sage)"
    />

    <path
      d="M52 178C78 214 218 216 254 158"
      stroke="var(--accent)"
      strokeOpacity="0.32"
      strokeWidth="7"
      strokeLinecap="round"
      className="anim-pulse-soft"
    />

    <g className="anim-twinkle">
      <path d="M96 64L100 73L109 77L100 81L96 90L92 81L83 77L92 73Z" fill="var(--amber)" />
    </g>
    <g className="anim-twinkle-delayed">
      <path d="M254 78L256.5 84L262.5 86.5L256.5 89L254 95L251.5 89L245.5 86.5L251.5 84Z" fill="var(--amber)" />
    </g>

    <g className="anim-twinkle">
      <line x1="112" y1="68" x2="102" y2="56" stroke="var(--amber)" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="126" y1="58" x2="122" y2="44" stroke="var(--amber)" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="104" y1="84" x2="90" y2="80" stroke="var(--amber)" strokeWidth="3.5" strokeLinecap="round" />
    </g>

    <g className="anim-float-slow">
      <path d="M180 62C176 46 188 36 200 40C202 52 192 62 180 62Z" fill="#3D8563" />
      <path d="M180 62C170 50 158 52 154 60C164 66 174 66 180 62Z" fill="#5CA47F" />

      <rect x="132" y="62" width="96" height="68" rx="30" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="2.5" />
      <rect x="122" y="84" width="12" height="24" rx="6" fill="var(--illus-hill-sage)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
      <rect x="226" y="84" width="12" height="24" rx="6" fill="var(--illus-hill-sage)" stroke="var(--illus-card-border)" strokeWidth="1.5" />

      <rect x="145" y="75" width="70" height="42" rx="18" fill="#111C17" />

      <g className="anim-blink">
        <path d="M161 96C163 90 171 90 173 96" stroke="#6CE4B4" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M187 96C189 90 197 90 199 96" stroke="#6CE4B4" strokeWidth="3.2" strokeLinecap="round" />
      </g>
      <path d="M175 103C177.5 106.5 182.5 106.5 185 103" stroke="#6CE4B4" strokeWidth="2.6" strokeLinecap="round" />

      <g transform="translate(88, 122) rotate(-3)">
        <rect x="0" y="0" width="142" height="94" rx="14" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="2" />
        <path d="M0 14C0 6.268 6.268 0 14 0H128C135.732 0 142 6.268 142 14V24H0V14Z" fill="var(--illus-card-bar-alt)" />
        <circle cx="15" cy="12" r="3.5" fill="#E3776E" />
        <circle cx="26" cy="12" r="3.5" fill="#E8B454" />
        <circle cx="37" cy="12" r="3.5" fill="#59A67D" />

        <circle cx="71" cy="58" r="18" fill="#235C42" />
        <path
          d="M65 66C65 66 65.8 59 70.5 54.5C73.5 51.5 78.5 51 78.5 51C78.5 51 78 56 75 59C70.5 63.5 65 66 65 66Z"
          stroke="#FBF8F3"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      <ellipse cx="122" cy="126" rx="11" ry="7" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.8" />
      <ellipse cx="222" cy="122" rx="11" ry="7" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.8" />
    </g>

    <g className="anim-float-alt">
      <rect x="44" y="210" width="34" height="34" rx="9" transform="rotate(-10 44 210)" fill="var(--illus-card-bar-alt)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
      <circle cx="62" cy="224" r="6" stroke="var(--accent-mid)" strokeWidth="2" />
      <line x1="66.5" y1="228.5" x2="71" y2="233" stroke="var(--accent-mid)" strokeWidth="2" strokeLinecap="round" />
    </g>
    <g className="anim-float-slow">
      <rect x="224" y="200" width="34" height="34" rx="9" transform="rotate(10 224 200)" fill="var(--amber-tint)" stroke="var(--amber-border)" strokeWidth="1.5" />
      <rect x="230" y="212" width="16" height="3" rx="1.5" fill="var(--amber)" />
      <rect x="229" y="219" width="12" height="3" rx="1.5" fill="var(--amber)" opacity="0.7" />
      <rect x="228" y="226" width="14" height="3" rx="1.5" fill="var(--amber)" opacity="0.5" />
    </g>
  </svg>
);

/**
 * Hero illustration for Current Tabs: cozy curled cat sleeping peacefully atop stacked browser tabs.
 */
export const SleepingCatTabsIllustration: React.FC = () => (
  <svg
    viewBox="0 0 280 185"
    fill="none"
    aria-hidden="true"
    className="illus-hero-cat"
  >
    <path
      d="M10 165C54 128 112 126 168 148C214 166 248 156 274 136V180H10V165Z"
      fill="var(--illus-hill-sage)"
    />
    <ellipse cx="148" cy="96" rx="104" ry="70" fill="var(--illus-blob-sage)" />

    <g className="anim-float-gentle">
      <rect x="52" y="54" width="186" height="104" rx="12" fill="#2A5F46" />
      <rect x="40" y="66" width="186" height="104" rx="12" fill="var(--illus-hill-sage)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
      <rect x="28" y="78" width="186" height="96" rx="12" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.8" />
      <path d="M28 90C28 83.373 33.373 78 40 78H202C208.627 78 214 83.373 214 90V98H28V90Z" fill="var(--illus-card-bar)" />
      <circle cx="42" cy="88" r="3" fill="#E3776E" />
      <circle cx="52" cy="88" r="3" fill="#E8B454" />
      <circle cx="62" cy="88" r="3" fill="#59A67D" />

      <rect x="44" y="110" width="24" height="20" rx="5" fill="var(--illus-card-bar-alt)" />
      <rect x="76" y="112" width="94" height="6" rx="3" fill="var(--illus-card-line)" />
      <rect x="76" y="123" width="66" height="5" rx="2.5" fill="var(--illus-card-line-muted)" />
      <rect x="44" y="140" width="24" height="20" rx="5" fill="var(--amber-tint)" />
      <rect x="76" y="142" width="108" height="6" rx="3" fill="var(--illus-card-line)" />
      <rect x="76" y="153" width="76" height="5" rx="2.5" fill="var(--illus-card-line-muted)" />
    </g>

    <g className="anim-breathe" transform="translate(88, 12)">
      <g className="anim-twinkle">
        <line x1="12" y1="22" x2="2" y2="12" stroke="var(--accent-mid)" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="20" y1="14" x2="14" y2="3" stroke="var(--accent-mid)" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="6" y1="32" x2="-4" y2="28" stroke="var(--accent-mid)" strokeWidth="2.4" strokeLinecap="round" />
      </g>

      <path
        d="M96 52C116 52 126 38 118 28C110 20 96 28 96 36"
        stroke="#E49A4E"
        strokeWidth="12"
        strokeLinecap="round"
        className="anim-cat-tail"
      />

      <ellipse cx="68" cy="44" rx="42" ry="22" fill="#EAA358" />
      <ellipse cx="68" cy="48" rx="32" ry="14" fill="#F7DFC2" opacity="0.55" />

      <path d="M62 24C64 28 64 33 62 37" stroke="#C8752B" strokeWidth="3" strokeLinecap="round" />
      <path d="M74 23C76 27 76 32 74 36" stroke="#C8752B" strokeWidth="3" strokeLinecap="round" />

      <ellipse cx="34" cy="42" rx="22" ry="18" fill="#EAA358" />
      <path d="M18 30L14 14L29 24Z" fill="#EAA358" />
      <path d="M18 27L16 17L26 24Z" fill="#F4C4A8" />
      <path d="M40 25L49 12L51 28Z" fill="#EAA358" />
      <path d="M42 25L48 16L49 27Z" fill="#F4C4A8" />

      <ellipse cx="34" cy="49" rx="14" ry="10" fill="#FFF7EC" />
      <path d="M23 41C25 44 29 44 31 41" stroke="#5A371A" strokeWidth="2" strokeLinecap="round" />
      <path d="M38 41C40 44 44 44 46 41" stroke="#5A371A" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34.5" cy="46" r="1.8" fill="#D57A66" />
      <ellipse cx="22" cy="57" rx="8" ry="5" fill="#FFF7EC" />
      <ellipse cx="47" cy="58" rx="8" ry="5" fill="#FFF7EC" />
    </g>

    <path
      d="M236 32L239 40L247 43L239 46L236 54L233 46L225 43L233 40Z"
      fill="var(--amber)"
      className="anim-twinkle-delayed"
    />
  </svg>
);

/**
 * Calm workspace detail vignette: open laptop with gently floating saved-tab chips & botanical leaves.
 */
export const WorkspaceLaptopIllustration: React.FC<{ tabCount: number }> = ({ tabCount }) => (
  <div className="detail-vignette" aria-hidden="true">
    <svg viewBox="0 0 180 175" fill="none" className="illus-laptop">
      <ellipse cx="90" cy="96" rx="72" ry="62" fill="var(--illus-blob-sage)" />
      <path d="M26 146C18 120 26 96 42 88C48 112 42 136 26 146Z" fill="#5A9A78" opacity="0.7" />
      <path d="M16 146C12 128 18 112 30 108C34 124 28 138 16 146Z" fill="#377355" opacity="0.8" />

      <g className="anim-float-slow">
        <rect x="42" y="24" width="28" height="26" rx="7" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
        <circle cx="56" cy="37" r="6" fill="var(--illus-card-bar-alt)" />
        <path d="M53 37L55.5 39.5L60 35" stroke="var(--accent-mid)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="anim-float-alt">
        <rect x="82" y="14" width="28" height="26" rx="7" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
        <rect x="89" y="22" width="14" height="3" rx="1.5" fill="var(--accent-mid)" />
        <rect x="89" y="28" width="10" height="3" rx="1.5" fill="var(--illus-card-line)" />
      </g>
      <g className="anim-float-slow">
        <rect x="120" y="30" width="28" height="26" rx="7" fill="var(--illus-card-bg)" stroke="var(--illus-card-border)" strokeWidth="1.5" />
        <circle cx="134" cy="43" r="5" fill="var(--amber)" opacity="0.7" />
      </g>

      <rect x="44" y="66" width="92" height="60" rx="7" fill="#1C3328" />
      <rect x="49" y="71" width="82" height="50" rx="4" fill="var(--illus-card-bg)" />
      <rect x="55" y="77" width="32" height="16" rx="3" fill="var(--illus-card-bar-alt)" />
      <rect x="92" y="77" width="33" height="16" rx="3" fill="var(--illus-card-bar)" stroke="var(--illus-card-border)" strokeWidth="1" />
      <rect x="55" y="98" width="70" height="5" rx="2.5" fill="var(--illus-card-line)" />
      <rect x="55" y="107" width="48" height="5" rx="2.5" fill="var(--illus-card-line-muted)" />
      <path d="M30 128H150L142 138H38L30 128Z" fill="#7D8C84" />
      <rect x="78" y="128" width="24" height="3" rx="1.5" fill="#5A6961" />
    </svg>
    <span className="vignette-pill">
      {tabCount} tab{tabCount === 1 ? '' : 's'} preserved
    </span>
  </div>
);

/**
 * Subtle organic botanical leaves tucked into the bottom corner of the sidebar.
 */
export const SidebarBotanicalAccent: React.FC = () => (
  <svg
    viewBox="0 0 180 70"
    fill="none"
    aria-hidden="true"
    className="sidebar-botanical"
  >
    <path d="M-8 70C12 42 48 34 78 52C58 66 28 72 -8 70Z" fill="var(--illus-hill-sage)" />
    <path d="M18 70C14 48 22 26 36 16C42 38 36 58 18 70Z" fill="#5D9B79" opacity="0.34" />
    <path d="M40 70C42 52 54 38 68 34C66 50 56 64 40 70Z" fill="#39765A" opacity="0.28" />
  </svg>
);
