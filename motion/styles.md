# CSS motion inventory

Computed CSSOM declarations in source order. These include historical declarations. Match selector, media query and cascade before using them. The running [screen traces](index.md) identify the effects that win on each tested view. Variables inherit from the target. `--ease` resolves to `cubic-bezier(.2,.85,.23,1)`. See the seven stylesheets in [compile order](../design-reference/compile.py).

| Condition | Selector | Declaration |
| --- | --- | --- |
|  | `button` | `transition = background .22s,color .22s,transform .21s var(--ease),opacity .2s` |
|  | `#overlay` | `animation = 0.2s ease 0s 1 normal none running fade` |
|  | `.sheet` | `animation = sheet .45s var(--ease)` |
|  | `#notice` | `transition = .32s var(--ease)` |
|  | `.art img` | `animation = 6s ease-in-out 0s infinite normal none running sail` |
|  | `.art::after` | `animation = 6s ease-in-out 0s infinite normal none running shade` |
|  | `.orbit` | `animation = 44s linear 0s infinite normal none running spin` |
|  | `.orbit + .orbit` | `animation-direction = reverse, animation-duration = 80s` |
|  | `.appear` | `animation = rise .45s var(--ease) backwards` |
|  | `.appear:nth-child(2)` | `animation-delay = 45ms` |
|  | `.appear:nth-child(3)` | `animation-delay = 80ms` |
|  | `.appear:nth-child(4)` | `animation-delay = 110ms` |
|  | `.appear:nth-child(5)` | `animation-delay = 145ms` |
|  | `.tabs::before` | `transition = .34s var(--ease)` |
|  | `.nav button.on svg` | `animation = pop .32s var(--ease)` |
|  | `.nav::before` | `transition = left .42s var(--ease)` |
|  | `.hero img` | `animation = 7s ease-in-out 0s infinite normal none running sail` |
|  | `.progress span` | `animation = grow .6s var(--ease), transition = width .5s var(--ease)` |
|  | `.switch` | `transition = 0.3s` |
|  | `.switch::before` | `transition = .3s var(--ease)` |
|  | `.chart div` | `animation = bars .8s var(--ease) backwards` |
|  | `.option` | `transition = 0.23s` |
|  | `.option.on .tiny` | `animation = pop .29s var(--ease)` |
|  (prefers-reduced-motion: reduce) | `*, ::before, ::after` | `animation = auto ease 0s 1 normal none running none, transition = none, scroll-behavior = auto` |
|  | `.welcome .dots button` | `transition = width .4s var(--ease),background .3s` |
|  | `.launch` | `animation = curtain 2s var(--ease) both` |
|  | `.launch .luminary` | `animation = turn 1.55s var(--ease) both` |
|  | `.launch .glint` | `animation = twinkle 1s .28s var(--ease) both` |
|  | `.launch svg:last-child` | `animation = reveal .68s .81s var(--ease) both` |
|  | `.tracks i` | `animation = 12s linear 0s infinite normal none running ripple` |
|  | `.tracks i:nth-child(2)` | `animation-delay = -2s` |
|  | `.tracks i:nth-child(3)` | `animation-delay = -4s` |
|  | `.tracks i:nth-child(4)` | `animation-delay = -6s` |
|  | `.tracks i:nth-child(5)` | `animation-delay = -8s` |
|  | `.object` | `animation = arrive 1.25s var(--ease) both` |
|  | `.object img` | `animation = 6s ease-in-out 0s infinite normal none running drift` |
|  | `.ticket, .stamp` | `animation = fly .82s .45s var(--ease) backwards` |
|  | `.stamp` | `animation-delay = 0.75s` |
|  | `.copy em` | `animation = words .78s var(--ease) backwards` |
|  | `.copy p` | `animation = rise .7s .35s var(--ease) backwards` |
|  | `#glass:has(.launch) .welcome *` | `animation-play-state = paused` |
|  | `.assistant .glint` | `animation = twinkle 1s .1s var(--ease) backwards` |
|  | `.pulse` | `animation = 0.6s ease 0s infinite alternate none running fade` |
|  | `.steps button` | `transition = width .55s var(--ease)` |
|  | `.steps button::after` | `transition = background 0.4s` |
|  | `.verse h1 strong, .verse h1 em` | `animation = set-type .83s var(--ease) both` |
|  | `.verse h1 em, #connection h1 i` | `animation-delay = 0.105s` |
|  | `.verse p` | `animation = rise .74s .24s var(--ease) backwards` |
|  | `.storyTop, .storyBottom, .storyText` | `transition = opacity .5s,transform .68s var(--ease)` |
|  | `.story.opening :is(.storyTop, .storyText, .storyBottom)` | `transition = none` |
|  | `.opening .verse *` | `animation-play-state = paused` |
|  | `.replay` | `animation = curtain 2.1s var(--ease) both` |
|  | `.signature` | `animation = 32s linear 0s infinite normal none running rotate-etch` |
|  | `.signature ellipse` | `animation = 7s ease-in-out 0s infinite alternate none running breathe-etch` |
|  | `.signature ellipse:nth-child(3n)` | `animation-delay = -1.1s` |
|  | `#connection` | `animation = resume-net .49s var(--ease)` |
|  | `.netBody h1` | `animation = rise .6s var(--ease)` |
|  | `.signalArt .end path` | `animation = 3.4s ease-in-out 0s infinite alternate none running weave` |
|  | `.signalArt .echo` | `animation = 1.9s ease-out 0s infinite normal none running pulse-net` |
|  | `.signalArt .end` | `transition = transform .66s var(--ease)` |
|  | `.restored .joined` | `animation = pop .37s .3s var(--ease) both` |
|  | `.restored .netBody h1, .restored .netBody p` | `animation = resume-net .55s var(--ease)` |
|  | `#connection.restored` | `animation = exit-net .42s 1.34s var(--ease) both` |
|  (prefers-reduced-motion: reduce) | `.story *, .signature, #connection *` | `animation = auto ease 0s 1 normal none running none, transition = none` |
|  | `.replay` | `animation = 2s ease 0s 1 normal both running openHome` |
|  | `.gateArt svg :is(path, ellipse)` | `animation = etch 1.55s calc(var(--n)*.018s) var(--ease) backwards,inkShift 4s ease-in-out calc(var(--n)*-.14s) infinite alternate` |
|  | `.gateArt span` | `animation = seal .9s .22s var(--ease) both` |
|  | `.personal > svg` | `animation = 27s linear 0s infinite normal none running turnGate` |
|  | `.primary:disabled` | `animation = 0.7s ease 0s infinite alternate none running pulseSoft` |
|  | `.screen .top h3` | `animation = rise .46s var(--ease)` |
|  | `.waveIcon i` | `animation = listen 1.4s ease-in-out calc(var(--j)*-.27s) infinite alternate` |
|  | `.sheet` | `animation = present .55s var(--ease)` |
|  | `.medallion::after, .medallion::before` | `animation = 2s ease 0s infinite normal none running beat` |
|  | `.medallion::after` | `animation-delay = 0.6s` |
|  | `.dial path` | `animation = meter .37s calc(var(--tick)*.012s) backwards` |
|  | `.option.on .ic` | `animation = seal .38s var(--ease)` |
|  | `.writer, .answerEntry` | `transition = background 0.25s, border-color 0.25s` |
|  | `details[open] > :not(summary)` | `animation = rise .36s var(--ease)` |
|  | `.answerEntry .on` | `animation = pop .4s var(--ease)` |
|  | `.answerEntry .on ~ .ic` | `animation = seal .35s var(--ease)` |
|  | `.ribbon path` | `animation = undulate 5s ease-in-out calc(var(--j)*-.065s) infinite alternate,trace 1.4s var(--ease) backwards` |
|  | `.quick` | `animation = rise .51s .07s var(--ease) backwards` |
|  | `.quick:nth-child(2)` | `animation-delay = 0.15s` |
|  | `.quick:nth-child(3)` | `animation-delay = 0.23s` |
|  | `.askBox` | `transition = border-color 0.26s` |
|  (prefers-reduced-motion: reduce) | `*, ::before, ::after` | `animation = auto ease 0s 1 normal none running none, transition = none, scroll-behavior = auto` |
|  | `.briefFoot input` | `transition = 0.25s` |
|  | `.briefFoot input:checked` | `animation = pop .32s var(--ease)` |
|  | `.needle` | `animation = 60s steps(60) 0s infinite normal none running sweepTime` |
|  | `.lastMinute .needle` | `animation-duration = 6s` |
|  | `.stampBox i` | `animation = sendSpark .96s calc(var(--j)*.015s + .15s) var(--ease) both` |
|  | `.stampBox > div, .pauseArt > span` | `animation = seal .86s var(--ease) both` |
|  | `.stampBox svg path` | `animation = checkIn .58s .37s var(--ease) backwards` |
|  | `.receiptCard` | `animation = printReceipt .77s .11s var(--ease) backwards` |
|  | `.answerStrip i` | `animation = grow .5s calc(.16s + var(--n)*.017s) var(--ease) backwards` |
|  | `.pauseArt i` | `animation = breatheHold 3s ease-in-out calc(var(--j)*-.15s) infinite alternate` |
|  | `.waiting span` | `animation = 1.5s ease 0s infinite normal none running beat` |
|  | `.profilePhoto` | `animation = seal .71s var(--ease)` |
|  | `.printField i` | `animation = lineFloat 5s calc(var(--n)*-.12s) ease-in-out infinite alternate` |
|  (prefers-reduced-motion: reduce) | `*, ::before, ::after` | `animation = auto ease 0s 1 normal none running none, transition = none, scroll-behavior = auto` |
|  | `#app[data-page="editMe"] .avatar` | `animation = seal .57s var(--ease)` |
|  | `#app[data-page="system"] .scroll > .tile` | `animation = seal .61s var(--ease)` |
|  (prefers-reduced-motion: reduce) | `*, ::before, ::after` | `animation = auto ease 0s 1 normal none running none, transition = none, scroll-behavior = auto` |
|  | `.keyPad button` | `animation = rise .48s var(--ease) backwards, transition = background 0.16s, color 0.16s, transform 0.16s` |
|  | `.keyPad button:nth-child(n+5)` | `animation-delay = 40ms` |
|  | `.keyPad button:nth-child(n+9)` | `animation-delay = 80ms` |
|  | `.keyPad button:nth-child(n+13)` | `animation-delay = 120ms` |
|  | `.keyPad button:nth-child(n+17)` | `animation-delay = 160ms` |
|  | `.clearSky` | `animation = rise .6s var(--ease) both` |
|  | `.clearSky h2` | `animation = rise .56s .04s var(--ease) both` |
|  | `.clearSky .flightAction` | `animation = rise .58s .14s var(--ease) backwards` |
|  | `.airTrail` | `animation = 3.3s linear 0s infinite normal none running airTrace` |
|  | `.gliders path` | `animation = twinkling 2.9s calc(-.53s * var(--i)) ease-in-out infinite` |
|  | `.planeMove` | `animation = 1.05s cubic-bezier(0.17, 0.79, 0.25, 1) 0s 1 normal both running launchPlane` |
|  | `.plane` | `animation = 5.4s ease-in-out 0s infinite normal none running glidePlane` |
|  | `.clearSky ~ .cell` | `animation = rise .5s .17s var(--ease) backwards` |
|  | `.clearSky ~ .cell:nth-last-child(2)` | `animation-delay = 0.22s` |
|  | `.clearSky ~ .cell:last-child` | `animation-delay = 0.28s` |
|  (prefers-reduced-motion: reduce) | `.clearSky, .clearSky *, .calculatorFace *, .clearSky ~ .cell` | `animation = auto ease 0s 1 normal none running none, transition = none` |
|  | `.folio` | `animation = 6s ease-in-out 0s infinite normal none running driftPaper` |
|  | `.leaf` | `animation = spreadPaper 6s var(--ease) infinite` |
|  | `.pulseDot::before, .onlineState::before` | `animation = 2s ease-in-out 0s infinite normal none running liveBlink` |
|  | `.teacherId .avatar, .registerPhoto .avatar` | `animation = seal .55s var(--ease)` |
|  | `.monitorHero::after` | `animation = 4s ease-in-out 0s infinite normal none running radarPulse` |
|  | `.mentor .silk` | `animation = seal .78s var(--ease)` |
|  | `.mentorTasks .cell` | `animation = rise .56s var(--ease) backwards` |
|  | `.mentorTasks .cell:nth-child(2)` | `animation-delay = 0.1s` |
|  | `.mentorTasks .cell:last-child` | `animation-delay = 0.2s` |
|  | `.working b` | `animation = rise .35s var(--ease)` |
|  | `.shuttle i` | `animation-duration = 1.6s, animation-timing-function = cubic-bezier(0.36, 0.11, 0.21, 1), animation-iteration-count = infinite, animation-direction = normal, animation-fill-mode = none, animation-play-state = running, animation-name = shuttleSpin, animation-timeline = auto, animation-range-start = normal, animation-range-end = normal, animation-delay = calc(var(--j) * -.038s)` |
|  | `.stepLine.finished span` | `animation = seal .4s var(--ease)` |
|  | `.stepLine.doing span` | `animation = 1.5s linear 0s infinite normal none running shuttleSpin` |
|  (prefers-reduced-motion: reduce) | `*, ::after, ::before` | `animation = auto ease 0s 1 normal none running none, transition = none` |
|  | `.aiWelcome .dots` | `animation = cloudIn 1s var(--ease) backwards` |
|  | `.starter` | `animation = rise .6s var(--ease) backwards` |
|  | `.starter:nth-child(2)` | `animation-delay = 0.06s` |
|  | `.starter:nth-child(3)` | `animation-delay = 0.12s` |
|  | `.starter:nth-child(4)` | `animation-delay = 0.18s` |
|  | `.conversation .askBox` | `transition = background 0.24s, border-color 0.25s` |
|  | `.conversation .askBox .send` | `animation = seal .4s var(--ease)` |
|  | `.workStatus i` | `transition = background 0.38s` |
|  | `.faculty .answerEntry .square.on::after` | `animation = seal .32s var(--ease)` |
|  | `#formulaLayer` | `animation = 0.21s ease 0s 1 normal none running fade` |
|  (prefers-reduced-motion: reduce) | `.aiWelcome .dots, .starter, .conversation .askBox .send, #formulaLayer, .faculty .answerEntry .square.on::after` | `animation = auto ease 0s 1 normal none running none` |
|  | `.flowWords span` | `animation = 0.33s ease 0s 1 normal backwards running revealWord` |
|  (prefers-reduced-motion: reduce) | `.flowWords span` | `animation = auto ease 0s 1 normal none running none` |
|  | `.aiPlan .progress span` | `transition = width .39s var(--ease)` |
|  | `.faculty .answerEntry:has(.square.on)::after` | `animation = rise .32s var(--ease)` |
|  (prefers-reduced-motion: reduce) | `.faculty .answerEntry:has(.square.on)::after` | `animation = auto ease 0s 1 normal none running none` |
|  | `.adSignal::before, .adOn::before` | `animation = 2.75s ease-out 0s infinite normal none running adPing` |
|  | `.adSignal.off::before` | `animation = auto ease 0s 1 normal none running none` |
|  | `.adShortcut svg` | `transition = transform .32s var(--ease)` |
|  | `.adBanner::after, .adIdentity::after` | `animation = adRipple 1.1s var(--ease)` |
|  | `.powerFace path` | `animation-delay = calc(var(--j)*10ms)` |
|  | `.adSeal` | `animation = adPop .56s var(--ease) backwards` |
|  (prefers-reduced-motion: reduce) | `.adSignal::before, .adOn::before, .powerFace path, .adBanner::after, .adIdentity::after, .adSeal` | `animation = auto ease 0s 1 normal none running none` |
|  | `.welcomeBack.denied .gateArt span svg` | `animation = seal .42s var(--ease) backwards` |
|  | `.welcomeBack .gateArt` | `transition = height .47s var(--ease),margin .47s var(--ease)` |
|  | `.firstVisit, .replayTour` | `animation = guideIn .55s .25s var(--ease) backwards` |
|  | `.compass g` | `animation = findNorth 1.3s var(--ease) backwards` |
|  | `#walk .spot` | `animation = 0.3s ease 0s 1 normal both running fade, transition = top .52s var(--ease),left .52s var(--ease),width .5s var(--ease),height .5s var(--ease)` |
|  | `.coach` | `animation = guideIn .47s var(--ease) both, transition = top .43s var(--ease)` |
|  (prefers-reduced-motion: reduce) | `.firstVisit, .replayTour, .compass g, #walk .spot, .coach, .welcomeBack .gateArt, .welcomeBack.denied .gateArt span svg` | `animation = auto ease 0s 1 normal none running none, transition = none` |

## Keyframes

```css
@keyframes sail {
  0%, 100% { transform: translateY(-1%) rotate(-1deg); }
  50% { transform: translateY(2%) rotate(1.2deg); }
}

@keyframes shade {
  50% { transform: scale(0.9); opacity: 0.5; }
}

@keyframes spin {
  100% { rotate: 360deg; }
}

@keyframes fade {
  0% { opacity: 0; }
}

@keyframes sheet {
  0% { transform: translateY(100%); }
}

@keyframes rise {
  0% { transform: translateY(15px); opacity: 0; }
}

@keyframes pop {
  0% { transform: scale(0.84); opacity: 0.2; }
}

@keyframes grow {
  0% { transform: scaleX(0); }
}

@keyframes bars {
  0% { transform: scaleY(0); }
}

@keyframes draw {
  0% { stroke-dashoffset: 300; }
}

@keyframes curtain {
  0%, 78% { clip-path: inset(0px); }
  100% { clip-path: inset(0px 0px 100%); }
}

@keyframes turn {
  0% { transform: translateX(60px) scale(0.2) rotate(-210deg); opacity: 0; }
  40% { transform: translateX(60px) scale(2) rotate(0deg); }
  53% { transform: translateX(60px) scale(1.8); }
  100% { transform: none; }
}

@keyframes twinkle {
  0% { transform: rotate(-120deg) scale(0); }
  60% { transform: rotate(20deg) scale(1.32); }
  100% { transform: none; }
}

@keyframes reveal {
  0% { clip-path: inset(0px 100% 0px 0px); transform: translateX(-16px); }
  100% { clip-path: inset(0px); }
}

@keyframes ripple {
  100% { transform: rotate(385deg); }
}

@keyframes arrive {
  0% { transform: translateY(60px) rotateY(-70deg) rotate(-22deg) scale(0.45); opacity: 0; }
  70% { transform: translateY(-6px) rotateY(7deg); }
}

@keyframes drift {
  0%, 100% { transform: translateY(-2%) rotate(-3deg); }
  50% { transform: translateY(2%) rotate(3deg); }
}

@keyframes fly {
  0% { transform: translateY(22px) rotate(8deg) scale(0.68); opacity: 0; }
}

@keyframes words {
  0% { transform: translateY(115%) skewY(6deg); }
}

@keyframes set-type {
  0% { transform: translateY(115%) rotate(4deg); opacity: 0.3; }
}

@keyframes rotate-etch {
  100% { transform: rotate(360deg); }
}

@keyframes breathe-etch {
  100% { rx: 63px; ry: 38px; }
}

@keyframes weave {
  100% { transform: scaleY(-0.95) rotate(17deg); }
}

@keyframes pulse-net {
  0% { transform: scale(0.5); }
  100% { opacity: 0; transform: scale(2); }
}

@keyframes resume-net {
  0% { opacity: 0; transform: translateY(20px); }
}

@keyframes exit-net {
  100% { opacity: 0; transform: translateY(-25px); }
}

@keyframes openHome {
  0%, 60% { opacity: 1; }
  89%, 100% { opacity: 0; }
}

@keyframes etch {
  0% { stroke-dashoffset: 810; }
}

@keyframes inkShift {
  0% { opacity: 0.14; }
  100% { opacity: 0.96; }
}

@keyframes turnGate {
  100% { transform: rotate(360deg); }
}

@keyframes seal {
  0% { transform: scale(0.2) rotate(-48deg); opacity: 0; }
  65% { transform: scale(1.09); }
}

@keyframes pulseSoft {
  100% { opacity: 0.85; }
}

@keyframes listen {
  100% { transform: scaleY(0.52); }
}

@keyframes present {
  0% { transform: translateY(75%) scale(0.84); opacity: 0.4; }
  70% { transform: translateY(-5px) scale(1.003); }
}

@keyframes beat {
  0% { transform: scale(0.82); opacity: 1; }
  100% { transform: scale(1.39); opacity: 0; }
}

@keyframes meter {
  0% { opacity: 0.09; stroke-dasharray: 2, 18; }
}

@keyframes undulate {
  0% { transform: scaleY(0.51) translateX(-9px) rotate(-6deg); }
  100% { transform: scaleY(1.18) translateX(12px) rotate(4deg); }
}

@keyframes trace {
  0% { stroke-dasharray: 0, 800; }
  100% { stroke-dasharray: 800, 0; }
}

@keyframes sweepTime {
  100% { transform: rotate(360deg); }
}

@keyframes sendSpark {
  0% { opacity: 0; translate: 0px 7px; height: 1px; }
  46% { opacity: 0.93; height: 19px; }
  100% { height: 8px; opacity: 0.27; }
}

@keyframes checkIn {
  0% { stroke-dashoffset: 54; }
}

@keyframes printReceipt {
  0% { transform: perspective(600px) rotateX(-14deg) translateY(28px); opacity: 0; }
}

@keyframes breatheHold {
  0% { scale: 0.64; opacity: 0.11; }
  100% { scale: 1; opacity: 0.6; }
}

@keyframes lineFloat {
  0% { rotate: -9deg; }
  100% { rotate: 8deg; }
}

@keyframes airTrace {
  100% { stroke-dashoffset: -54; }
}

@keyframes twinkling {
  0%, 100% { opacity: 0.25; transform: scale(0.68); }
  55% { opacity: 1; transform: scale(1.08); }
}

@keyframes launchPlane {
  0% { opacity: 0; transform: translate(-48px, 69px) rotate(-14deg); }
}

@keyframes glidePlane {
  0%, 100% { transform: translate(-3px, 4px) rotate(-3deg); }
  50% { transform: translate(3px, -7px) rotate(3deg); }
}

@keyframes spreadPaper {
  0%, 85%, 100% { transform: rotate(1deg) rotateY(-20deg); }
  22%, 60% { transform: rotate(calc(-16deg + var(--k)*17deg)) rotateY(-13deg); }
}

@keyframes driftPaper {
  50% { transform: translateY(-5px) rotate(-10deg); }
}

@keyframes liveBlink {
  50% { opacity: 0.24; }
}

@keyframes radarPulse {
  50% { transform: rotate(37deg) scale(1.13); }
}

@keyframes shuttleSpin {
  50% { transform: rotate(calc(var(--j)*16deg + 130deg)) scaleY(.65); }
  100% { transform: rotate(calc(var(--j)*16deg + 180deg)); }
}

@keyframes cloudIn {
  0% { opacity: 0; transform: translateY(15px) scale(0.72) rotate(-14deg); filter: blur(5px); }
}

@keyframes revealWord {
  0% { opacity: 0; filter: blur(2px); }
}

@keyframes adPing {
  0%, 12% { box-shadow: rgba(149, 149, 149, 0.467) 0px 0px 0px 0px; }
  65%, 100% { box-shadow: rgba(149, 149, 149, 0) 0px 0px 0px 6px; }
}

@keyframes adRipple {
  0% { opacity: 0; transform: scale(0.35) rotate(-15deg); }
}

@keyframes adDial {
  0% { opacity: 0.06; stroke-dasharray: 1, 18; }
  100% { opacity: 1; stroke-dasharray: 18, 0; }
}

@keyframes adPop {
  0% { opacity: 0; transform: scale(0.5) rotate(-22deg); }
  70% { transform: scale(1.08); }
}

@keyframes findNorth {
  0% { transform: rotate(-230deg); }
  60% { transform: rotate(28deg); }
  84% { transform: rotate(-12deg); }
}

@keyframes guideIn {
  0% { opacity: 0; transform: translateY(11px) scale(0.966); }
}
```
