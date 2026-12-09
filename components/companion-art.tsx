import { useId } from "react";
import type { CompanionLook } from "@/lib/companion";

/** What the companion is doing: resting, writing at a steady pace, writing quickly, or celebrating. */
export type CompanionMood = "rest" | "steady" | "busy" | "cheer";

const FUR: Record<string, { coat: string; face: string; ear: string }> = {
  bear: { coat: "#b5835a", face: "#ecd2b3", ear: "#ecd2b3" },
  cat: { coat: "#9a9aa3", face: "#f3f1ee", ear: "#f0b9b6" },
  bunny: { coat: "#d6c9bc", face: "#f6efe7", ear: "#f0b9b6" },
  fox: { coat: "#d9783a", face: "#fbf3e8", ear: "#5b3a29" },
};

const SWEATER: Record<string, string> = {
  sage: "#7f9c86",
  oat: "#d8c7a3",
  rust: "#b5583a",
  plum: "#7b4f72",
  sky: "#7aa7c7",
  ink: "#2f3d4f",
};

const WALL: Record<string, string> = {
  plain: "#efe7d6",
  shelf: "#ebe3d2",
  rain: "#dfe3e1",
  sunrise: "#f3e6d6",
  lights: "#39425a",
};

const INK = "#2b2420";

function Scene({ scene, uid }: { scene: string; uid: string }) {
  if (scene === "shelf") {
    const books = [
      [20, 44, 9, 26, "#7b4f72"], [30, 40, 8, 30, "#c98a4b"], [39, 47, 10, 23, "#5c7f8a"], [50, 42, 7, 28, "#b5583a"],
      [58, 45, 9, 25, "#7f9c86"], [72, 50, 22, 7, "#d8c7a3"], [72, 43, 18, 7, "#2f3d4f"],
      [22, 94, 8, 24, "#5c7f8a"], [31, 90, 9, 28, "#d8c7a3"], [41, 96, 7, 22, "#b5583a"], [62, 92, 9, 26, "#7b4f72"],
      [72, 95, 8, 23, "#c98a4b"], [81, 91, 9, 27, "#7f9c86"],
      [232, 62, 8, 24, "#b5583a"], [241, 58, 9, 28, "#5c7f8a"], [251, 64, 7, 22, "#d8c7a3"], [259, 60, 9, 26, "#7b4f72"],
    ] as const;
    return (
      <g>
        {books.map(([x, y, w, h, fill], index) => (
          <rect key={index} x={x} y={y} width={w} height={h} rx="1.5" fill={fill} />
        ))}
        <rect x="14" y="70" width="92" height="5" rx="2" fill="#a67c52" />
        <rect x="14" y="118" width="92" height="5" rx="2" fill="#a67c52" />
        <rect x="224" y="86" width="82" height="5" rx="2" fill="#a67c52" />
        <rect x="280" y="72" width="14" height="14" rx="3" fill="#c7744f" />
        <ellipse cx="287" cy="66" rx="5" ry="9" fill="#6f9a6e" />
        <ellipse cx="281" cy="69" rx="4" ry="8" fill="#7daa7b" transform="rotate(-28 281 69)" />
        <ellipse cx="293" cy="69" rx="4" ry="8" fill="#7daa7b" transform="rotate(28 293 69)" />
      </g>
    );
  }
  if (scene === "rain" || scene === "sunrise") {
    return (
      <g>
        <defs>
          <clipPath id={`${uid}-glass`}>
            <rect x="212" y="28" width="82" height="86" rx="3" />
          </clipPath>
          <linearGradient id={`${uid}-dawn`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fb3c9" />
            <stop offset="0.55" stopColor="#f7c58b" />
            <stop offset="1" stopColor="#f08a5d" />
          </linearGradient>
        </defs>
        <rect x="206" y="22" width="94" height="98" rx="5" fill="#f7f3ea" stroke="#cfc6b4" strokeWidth="1.5" />
        <g clipPath={`url(#${uid}-glass)`}>
          {scene === "rain" ? (
            <>
              <rect x="212" y="28" width="82" height="86" fill="#3f5068" />
              <g stroke="#b9cbe0" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="7 15" opacity="0.8">
                {[222, 234, 245, 256, 268, 280, 292, 304].map((x, index) => (
                  <line key={x} className="pal-rain" x1={x} y1="20" x2={x - 18} y2="122" style={{ animationDelay: `${-index * 0.23}s` }} />
                ))}
              </g>
            </>
          ) : (
            <>
              <rect x="212" y="28" width="82" height="86" fill={`url(#${uid}-dawn)`} />
              <circle className="pal-sun" cx="253" cy="92" r="15" fill="#ffe08a" />
              <path d="M212 104 Q232 88 252 100 T294 94 V114 H212 Z" fill="#6f8f7a" />
              <path d="M212 110 Q240 98 262 108 T294 104 V114 H212 Z" fill="#587561" />
            </>
          )}
        </g>
        <line x1="253" y1="28" x2="253" y2="114" stroke="#f7f3ea" strokeWidth="3" />
        <line x1="212" y1="70" x2="294" y2="70" stroke="#f7f3ea" strokeWidth="3" />
        <rect x="202" y="118" width="102" height="6" rx="2" fill="#e6dfd0" stroke="#cfc6b4" strokeWidth="1" />
      </g>
    );
  }
  if (scene === "lights") {
    const bulbs = [
      [18, 28, "#ffd27a"], [52, 38, "#ff9f7a"], [88, 41, "#ffe9a8"], [124, 35, "#9fd3c7"], [160, 27, "#ffd27a"],
      [196, 33, "#ff9f7a"], [232, 40, "#ffe9a8"], [268, 37, "#9fd3c7"], [302, 27, "#ffd27a"],
    ] as const;
    return (
      <g>
        <path d="M0 20 Q80 52 160 26 T320 22" fill="none" stroke="#8a8fa3" strokeWidth="1.5" />
        {bulbs.map(([x, y, fill], index) => (
          <g key={x} className="pal-bulb" style={{ animationDelay: `${(index % 4) * 0.6}s` }}>
            <circle cx={x} cy={y + 5} r="11" fill={fill} opacity="0.18" />
            <circle cx={x} cy={y + 5} r="4.5" fill={fill} />
          </g>
        ))}
      </g>
    );
  }
  return (
    <g>
      <rect x="30" y="34" width="56" height="46" rx="3" fill="#fbf8f0" stroke="#b79a78" strokeWidth="3" />
      <path d="M34 76 L50 54 L60 66 L68 58 L82 76 Z" fill="#9db7a3" />
      <circle cx="72" cy="46" r="5" fill="#f1c77a" />
    </g>
  );
}

function Ears({ character }: { character: string }) {
  const fur = FUR[character] ?? FUR.bear;
  if (character === "cat" || character === "fox") {
    const tall = character === "fox";
    return (
      <g>
        <path d={tall ? "M122 78 L128 36 L156 62 Z" : "M126 76 L132 44 L154 62 Z"} fill={fur.coat} />
        <path d={tall ? "M198 78 L192 36 L164 62 Z" : "M194 76 L188 44 L166 62 Z"} fill={fur.coat} />
        <path d={tall ? "M129 66 L131 46 L145 62 Z" : "M132 68 L134 52 L146 62 Z"} fill={tall ? "#fbf3e8" : fur.ear} />
        <path d={tall ? "M191 66 L189 46 L175 62 Z" : "M188 68 L186 52 L174 62 Z"} fill={tall ? "#fbf3e8" : fur.ear} />
        {tall ? (
          <>
            <path d="M126 50 L128 36 L137 45 Z" fill={fur.ear} />
            <path d="M194 50 L192 36 L183 45 Z" fill={fur.ear} />
          </>
        ) : null}
      </g>
    );
  }
  if (character === "bunny") {
    return (
      <g>
        <ellipse cx="143" cy="44" rx="10" ry="28" fill={fur.coat} transform="rotate(-9 143 44)" />
        <ellipse cx="177" cy="44" rx="10" ry="28" fill={fur.coat} transform="rotate(9 177 44)" />
        <ellipse cx="143" cy="46" rx="4.5" ry="19" fill={fur.ear} transform="rotate(-9 143 46)" />
        <ellipse cx="177" cy="46" rx="4.5" ry="19" fill={fur.ear} transform="rotate(9 177 46)" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="131" cy="68" r="14" fill={fur.coat} />
      <circle cx="189" cy="68" r="14" fill={fur.coat} />
      <circle cx="131" cy="68" r="7" fill={fur.ear} />
      <circle cx="189" cy="68" r="7" fill={fur.ear} />
    </g>
  );
}

function Hat({ hat }: { hat: string }) {
  if (hat === "glasses") {
    return (
      <g fill="none" stroke="#3b3531" strokeWidth="2">
        <circle cx="146" cy="96" r="10" fill="#ffffff" fillOpacity="0.25" />
        <circle cx="174" cy="96" r="10" fill="#ffffff" fillOpacity="0.25" />
        <path d="M156 95 Q160 92 164 95" />
      </g>
    );
  }
  if (hat === "beanie") {
    return (
      <g>
        <path d="M126 82 C124 46 196 46 194 82 Z" fill="#c9564a" />
        <rect x="123" y="76" width="74" height="11" rx="5.5" fill="#e07a6c" />
        <circle cx="160" cy="52" r="7" fill="#f3ead7" />
      </g>
    );
  }
  if (hat === "headphones") {
    return (
      <g>
        <path d="M125 94 C123 46 197 46 195 94" fill="none" stroke="#3d4a57" strokeWidth="6" strokeLinecap="round" />
        <rect x="116" y="84" width="15" height="26" rx="6" fill="#3d4a57" />
        <rect x="189" y="84" width="15" height="26" rx="6" fill="#3d4a57" />
        <rect x="119" y="89" width="5" height="16" rx="2.5" fill="#e7b84a" />
        <rect x="196" y="89" width="5" height="16" rx="2.5" fill="#e7b84a" />
      </g>
    );
  }
  if (hat === "beret") {
    return (
      <g>
        <ellipse cx="154" cy="64" rx="36" ry="13" fill="#34495e" transform="rotate(-10 154 64)" />
        <path d="M150 50 q2 -7 6 -6" fill="none" stroke="#34495e" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }
  return null;
}

function Extras({ extras }: { extras: string[] }) {
  const has = (id: string) => extras.includes(id);
  return (
    <g>
      {has("lamp") ? <ellipse className="pal-glow" cx="222" cy="158" rx="46" ry="22" fill="#ffe9a8" opacity="0.3" /> : null}
      {has("candle") ? (
        <g>
          <circle className="pal-glow" cx="27" cy="148" r="14" fill="#ffd27a" opacity="0.28" />
          <rect x="22" y="154" width="10" height="14" rx="2" fill="#f3ead7" stroke="#d9cfba" strokeWidth="1" />
          <ellipse className="pal-flame" cx="27" cy="148.500" rx="3" ry="5" fill="#f6b24a" />
        </g>
      ) : null}
      {has("mug") ? (
        <g>
          <g className="pal-steam" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.7">
            <path d="M50 146 q-3 -5 0 -9 q3 -4 0 -8" />
            <path d="M58 146 q3 -5 0 -9 q-3 -4 0 -8" />
          </g>
          <path d="M64 155 q9 0 9 6 t-9 6" fill="none" stroke="#d9d2c2" strokeWidth="3" />
          <rect x="44" y="150" width="21" height="18" rx="3.5" fill="#f7f3ea" stroke="#d9d2c2" strokeWidth="1.2" />
          <rect x="44" y="156" width="21" height="4" fill="#c9564a" opacity="0.7" />
        </g>
      ) : null}
      {has("books") ? (
        <g>
          <rect x="74" y="160" width="34" height="8" rx="1.5" fill="#7b4f72" />
          <rect x="77" y="152" width="30" height="8" rx="1.5" fill="#c98a4b" />
          <rect x="75" y="144" width="32" height="8" rx="1.5" fill="#5c7f8a" />
          <rect x="79" y="146.500" width="10" height="3" rx="1" fill="#f7f3ea" opacity="0.7" />
        </g>
      ) : null}
      {has("lamp") ? (
        <g>
          <path d="M248 166 L248 128 L232 114" fill="none" stroke="#3d4a57" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse cx="248" cy="166.500" rx="13" ry="3.5" fill="#3d4a57" />
          <path d="M216 120 L236 102 L246 114 L226 130 Z" fill="#e7b84a" stroke="#c9992f" strokeWidth="1" strokeLinejoin="round" />
        </g>
      ) : null}
      {has("plant") ? (
        <g>
          <ellipse cx="283" cy="140" rx="5" ry="13" fill="#6f9a6e" />
          <ellipse cx="275" cy="145" rx="4.5" ry="11" fill="#7daa7b" transform="rotate(-32 275 145)" />
          <ellipse cx="291" cy="145" rx="4.5" ry="11" fill="#7daa7b" transform="rotate(32 291 145)" />
          <path d="M272 152 h22 l-3 16 h-16 Z" fill="#c7744f" />
          <rect x="270" y="150" width="26" height="5" rx="2" fill="#d98a63" />
        </g>
      ) : null}
    </g>
  );
}

function Tool({ tool }: { tool: string }) {
  if (tool === "laptop") {
    return (
      <g>
        <rect x="126" y="132" width="68" height="38" rx="5" fill="#c9d1ce" stroke="#a9b3af" strokeWidth="1.2" />
        <circle cx="160" cy="151" r="4" fill="#aab5b0" />
        <rect x="119" y="168" width="82" height="5" rx="2.5" fill="#9aa5a0" />
      </g>
    );
  }
  if (tool === "typewriter") {
    return (
      <g>
        <g className="pal-paper">
          <rect x="141" y="122" width="38" height="26" rx="1.5" fill="#fbf8f0" stroke="#d6cfbf" strokeWidth="1" />
          <path d="M146 129 h28 M146 134 h22 M146 139 h26" stroke="#b9c3bd" strokeWidth="1.2" strokeLinecap="round" />
        </g>
        <rect x="127" y="141" width="66" height="8" rx="4" fill="#2f373f" />
        <rect x="123" y="147" width="74" height="24" rx="6" fill="#46505a" />
        <g fill="#e9e4d6">
          {[134, 143, 152, 161, 170, 179].map((x) => (
            <circle key={x} cx={x + 3} cy="157" r="2.6" />
          ))}
          {[138, 147, 156, 165, 174].map((x) => (
            <circle key={x} cx={x + 3} cy="164.500" r="2.6" />
          ))}
        </g>
      </g>
    );
  }
  return (
    <g>
      <path d="M136 159 L198 159 L205 175 L129 175 Z" fill="#fbf8f0" stroke="#d6cfbf" strokeWidth="1" strokeLinejoin="round" />
      {tool === "notebook" ? <path d="M167 159 L167 175" stroke="#d6cfbf" strokeWidth="1.2" /> : null}
      <path d="M140 164 h20 M139 168 h17 M138 172 h21" stroke="#b9c3bd" strokeWidth="1.2" strokeLinecap="round" />
      <path className="pal-lines" d="M172 164 h10 M172.500 168 h14" stroke="#b9c3bd" strokeWidth="1.2" strokeLinecap="round" />
      {tool === "quill" ? (
        <g>
          <rect x="212" y="156" width="14" height="12" rx="3" fill="#2f3d4f" />
          <rect x="214" y="153" width="10" height="4" rx="1.5" fill="#46566b" />
        </g>
      ) : null}
    </g>
  );
}

/** The pencil or quill the writing hand holds. Drawn with the hand so the two move together. */
function Held({ tool }: { tool: string }) {
  if (tool === "quill") {
    return (
      <g>
        <path d="M177 164 L194 128" stroke="#6b5a4a" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M195 124 C208 130 206 148 185 153 C185 142 188 132 195 124 Z" fill="#f4efe6" stroke="#cbbfae" strokeWidth="1" />
      </g>
    );
  }
  if (tool === "notebook") {
    return (
      <g>
        <path d="M176 166 L190 138" stroke="#e2b23c" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M176 166 L177.500 163" stroke="#3b3531" strokeWidth="2" strokeLinecap="round" />
        <path d="M189 140 L190.500 137" stroke="#e58f8a" strokeWidth="4.5" strokeLinecap="round" />
      </g>
    );
  }
  return null;
}

/**
 * The companion at its desk, drawn from the chosen look. The picture is decoration with one line
 * of description; what the companion says is written out beside it by the caller.
 */
export function CompanionArt({ look, mood, label }: { look: CompanionLook; mood: CompanionMood; label: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const fur = FUR[look.character] ?? FUR.bear;
  const sweater = SWEATER[look.sweater] ?? SWEATER.sage;
  const cheer = mood === "cheer";
  // A laptop or typewriter sits between the hands. A notebook or page is written on by the right hand.
  const wide = look.tool === "laptop" || look.tool === "typewriter";
  const sleeve = { fill: "none", stroke: sweater, strokeWidth: 15, strokeLinecap: "round" as const };

  return (
    <svg className="pal" data-mood={mood} viewBox="0 0 320 230" role="img" aria-label={label}>
      <rect width="320" height="230" fill={WALL[look.scene] ?? WALL.plain} />
      <Scene scene={look.scene} uid={uid} />

      <g className="pal-body">
        <path d="M108 230 C108 152 122 134 160 134 C198 134 212 152 212 230 Z" fill={sweater} />
        <path d="M144 136 Q160 146 176 136" fill="none" stroke="#000000" strokeOpacity="0.12" strokeWidth="3" strokeLinecap="round" />
        <g className="pal-head">
          <Ears character={look.character} />
          <circle cx="160" cy="96" r="36" fill={fur.coat} />
          {look.character === "fox" ? <path d="M128 104 Q144 96 160 110 Q176 96 192 104 Q186 128 160 131 Q134 128 128 104 Z" fill={fur.face} /> : null}
          <ellipse cx="160" cy="111" rx="13" ry="9.500" fill={fur.face} />
          <circle cx="136" cy="109" r="5.500" fill="#f2a7a0" opacity="0.5" />
          <circle cx="184" cy="109" r="5.500" fill="#f2a7a0" opacity="0.5" />
          {cheer ? (
            <g fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round">
              <path d="M142 98 q5 -6 10 0" />
              <path d="M168 98 q5 -6 10 0" />
            </g>
          ) : (
            <g className="pal-eyes" fill={INK}>
              <ellipse cx="147" cy="96" rx="3.400" ry="4.300" />
              <ellipse cx="173" cy="96" rx="3.400" ry="4.300" />
              <circle cx="148.200" cy="94.500" r="1.100" fill="#ffffff" />
              <circle cx="174.200" cy="94.500" r="1.100" fill="#ffffff" />
            </g>
          )}
          <ellipse cx="160" cy="106.500" rx="4" ry="3" fill={INK} />
          <path d={cheer ? "M154 112 Q160 120 166 112 Z" : "M155.500 112.500 Q160 116.500 164.500 112.500"} fill={cheer ? "#8c3b3b" : "none"} stroke={INK} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          {look.character === "cat" ? (
            <path d="M140 110 h-14 M140 114 l-13 4 M180 110 h14 M180 114 l13 4" stroke={INK} strokeOpacity="0.45" strokeWidth="1" strokeLinecap="round" />
          ) : null}
          <Hat hat={look.hat} />
        </g>
      </g>

      <rect x="12" y="168" width="296" height="15" rx="4" fill="#b98a5e" />
      <rect x="12" y="168" width="296" height="4" rx="2" fill="#cda071" />
      <rect x="22" y="183" width="276" height="47" fill="#9c6f47" />
      <rect x="22" y="183" width="276" height="5" fill="#000000" opacity="0.12" />

      <Extras extras={look.extras} />
      <Tool tool={look.tool} />

      {cheer ? (
        <g className="pal-arms-up">
          <path d="M124 150 C106 142 104 124 110 110" {...sleeve} />
          <path d="M196 150 C214 142 216 124 210 110" {...sleeve} />
          <circle cx="110" cy="106" r="8" fill={fur.coat} />
          <circle cx="210" cy="106" r="8" fill={fur.coat} />
          <g className="pal-spark" fill="#f1c77a">
            <path d="M92 84 l2.500 6 l6 2.500 l-6 2.500 l-2.500 6 l-2.500 -6 l-6 -2.500 l6 -2.500 Z" />
            <path d="M232 80 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" />
            <path d="M222 56 l1.500 4 l4 1.500 l-4 1.500 l-1.500 4 l-1.500 -4 l-4 -1.500 l4 -1.500 Z" />
          </g>
        </g>
      ) : wide ? (
        <g>
          <g className="pal-key-left">
            <path d="M122 148 C108 156 106 164 116 166" {...sleeve} />
            <circle cx="119" cy="165" r="7.500" fill={fur.coat} />
          </g>
          <g className="pal-key-right">
            <path d="M198 148 C212 156 214 164 204 166" {...sleeve} />
            <circle cx="201" cy="165" r="7.500" fill={fur.coat} />
          </g>
        </g>
      ) : (
        <g>
          <path d="M122 148 C110 162 122 168 140 166" {...sleeve} />
          <circle cx="144" cy="165" r="7.500" fill={fur.coat} />
          <g className="pal-hand">
            <path d="M198 148 C210 162 198 168 182 166" {...sleeve} />
            <Held tool={look.tool} />
            <circle cx="177" cy="165" r="7.500" fill={fur.coat} />
          </g>
        </g>
      )}
    </svg>
  );
}
