# Motion effects · V11

Look up the effect number in a state or [transition](transitions.md). Durations and delays are milliseconds. In [effects.json](effects.json) use effect easing on the whole timeline, then keyframe easing on the departing segment. A linear outer timeline may contain eased segments. Preserve intermediate offsets. `computedOffset` is a fraction. CSS transform lists retain their original order. Use the resolved resting layout for identity and underlying values. The [CSS inventory](styles.md) also records declarations, including overridden ones.

## M001

`set-type` · 830 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(115%) rotate(4deg) opacity=0.3`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M002

`rise` · 740 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M003

`js` · 360 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(-15px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M004

`etch` · 1550 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=810px`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=0px`

## M005

`inkShift` · 4000 ms · linear · fill none · alternate · repeats loop

- **0%** · ease-in-out · `opacity=0.14`
- **100%** · ease-in-out · `opacity=0.96`

## M006

`seal` · 900 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M007

`js` · 375 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(12px) opacity=0.12`
- **100%** · linear · `transform=none opacity=1`

## M008

`js` · 610 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(24px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M009

`fade` · 200 ms · linear · fill none · normal · repeats 1

- **0%** · ease · `opacity=0`
- **100%** · ease · `opacity=1`

## M010

`present` · 550 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(75%) scale(0.84) opacity=0.4`
- **70%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(-5px) scale(1.003)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M011

`beat` · 2000 ms · linear · fill none · normal · repeats loop

- **0%** · ease · `transform=scale(0.82) opacity=1`
- **100%** · ease · `transform=scale(1.39) opacity=0`

## M012

`js` · 450 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(18px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M013

`turnGate` · 27000 ms · linear · fill none · normal · repeats loop

- **0%** · linear · `transform=none`
- **100%** · linear · `transform=rotate(360deg)`

## M014

`height` · 470 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=151.92px`
- **100%** · linear · `height=109.72px`

## M015

`margin-bottom` · 470 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `marginBottom=16.88px`
- **100%** · linear · `marginBottom=13px`

## M016

`margin-top` · 470 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `marginTop=16.88px`
- **100%** · linear · `marginTop=5px`

## M017

`seal` · 420 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M018

`js` · 340 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(0px)`
- **20%** · linear · `transform=translateX(-4px)`
- **40%** · linear · `transform=translateX(4px)`
- **60%** · linear · `transform=translateX(-2px)`
- **80%** · linear · `transform=translateX(2px)`
- **100%** · linear · `transform=translateX(0px)`

## M019

`js` · 310 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(-6px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M020

`rise` · 460 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M021

`rise` · 450 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M022

`js` · 375 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(32px) opacity=0.12`
- **100%** · linear · `transform=none opacity=1`

## M023

`js` · 405 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(12px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M024

`guideIn` · 550 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(11px) scale(0.966) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M025

`findNorth` · 1300 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(-230deg)`
- **60%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(28deg)`
- **84%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(-12deg)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none`

## M026

`pop` · 320 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.84) opacity=0.2`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M027

`js` · 440 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(12px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M028

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(12.5% - 6px)`
- **100%** · linear · `left=calc(87.5% - 21px)`

## M029

`lineFloat` · 5000 ms · linear · fill none · alternate · repeats loop

- **0%** · ease-in-out · `rotate=-9deg`
- **100%** · ease-in-out · `rotate=8deg`

## M030

`seal` · 710 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M031

`js` · 500 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(18px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M032

`seal` · 570 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M033

`seal` · 610 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M034

`sweepTime` · 60000 ms · linear · fill none · normal · repeats loop

- **0%** · steps(60) · `transform=none`
- **100%** · steps(60) · `transform=rotate(360deg)`

## M035

`pop` · 290 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.84) opacity=0.2`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M036

`js` · 330 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(11px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M037

`breatheHold` · 3000 ms · linear · fill none · alternate · repeats loop

- **0%** · ease-in-out · `opacity=0.11 scale=0.64`
- **100%** · ease-in-out · `opacity=0.6 scale=1`

## M038

`seal` · 860 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M039

`rise` · 480 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M040

`sendSpark` · 960 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `translate=0px 7px opacity=0 height=1px`
- **46%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `opacity=0.93 height=19px`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `translate=none opacity=0.27 height=8px`

## M041

`checkIn` · 580 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=54px`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=0px`

## M042

`printReceipt` · 770 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=perspective(600px) rotateX(-14deg) translateY(28px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M043

`grow` · 500 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scaleX(0)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none`

## M044

`meter` · 370 ms · linear · fill backwards · normal · repeats 1

- **0%** · ease · `strokeDasharray=2px, 18px opacity=0.09`
- **100%** · ease · `strokeDasharray=none opacity=1`

## M045

`meter` · 370 ms · linear · fill backwards · normal · repeats 1

- **0%** · ease · `strokeDasharray=2px, 18px opacity=0.09`
- **100%** · ease · `strokeDasharray=none opacity=0.22`

## M046

`grow` · 600 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scaleX(0)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none`

## M047

`driftPaper` · 6000 ms · linear · fill none · normal · repeats loop

- **0%** · ease-in-out · `transform=rotate(-7deg)`
- **50%** · ease-in-out · `transform=translateY(-5px) rotate(-10deg)`
- **100%** · ease-in-out · `transform=rotate(-7deg)`

## M048

`spreadPaper` · 6000 ms · linear · fill none · normal · repeats loop

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **22%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(-16deg) rotateY(-13deg)`
- **60%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(-16deg) rotateY(-13deg)`
- **85%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`

## M049

`spreadPaper` · 6000 ms · linear · fill none · normal · repeats loop

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **22%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-13deg)`
- **60%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-13deg)`
- **85%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`

## M050

`spreadPaper` · 6000 ms · linear · fill none · normal · repeats loop

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **22%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(18deg) rotateY(-13deg)`
- **60%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(18deg) rotateY(-13deg)`
- **85%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(1deg) rotateY(-20deg)`

## M051

`liveBlink` · 2000 ms · linear · fill none · normal · repeats loop

- **0%** · ease-in-out · `opacity=1`
- **50%** · ease-in-out · `opacity=0.24`
- **100%** · ease-in-out · `opacity=1`

## M052

`listen` · 1400 ms · linear · fill none · alternate · repeats loop

- **0%** · ease-in-out · `transform=none`
- **100%** · ease-in-out · `transform=scaleY(0.52)`

## M053

`js` · 430 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(17px) scale(0.98) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M054

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(10% - 5.5px)`
- **100%** · linear · `left=calc(90% - 21.5px)`

## M055

`seal` · 550 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M056

`fade` · 210 ms · linear · fill none · normal · repeats 1

- **0%** · ease · `opacity=0`
- **100%** · ease · `opacity=1`

## M057

`seal` · 380 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M058

`radarPulse` · 4000 ms · linear · fill none · normal · repeats loop

- **0%** · ease-in-out · `transform=rotate(33deg)`
- **50%** · ease-in-out · `transform=rotate(37deg) scale(1.13)`
- **100%** · ease-in-out · `transform=rotate(33deg)`

## M059

`draw` · 1100 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=300px`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDashoffset=0px`

## M060

`bars` · 800 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scaleY(0)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none`

## M061

`adRipple` · 1100 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.35) rotate(-15deg) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=rotate(-46deg) opacity=1`

## M062

`adPing` · 2750 ms · linear · fill none · normal · repeats loop

- **0%** · ease-out · `boxShadow=rgba(149, 149, 149, 0.467) 0px 0px 0px 0px`
- **12%** · ease-out · `boxShadow=rgba(149, 149, 149, 0.467) 0px 0px 0px 0px`
- **65%** · ease-out · `boxShadow=rgba(149, 149, 149, 0) 0px 0px 0px 6px`
- **100%** · ease-out · `boxShadow=rgba(149, 149, 149, 0) 0px 0px 0px 6px`

## M063

`js` · 475 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(17px) scale(0.975) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M064

`adDial` · 580 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDasharray=1px, 18px opacity=0.06`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `strokeDasharray=18px, 0px opacity=1`

## M065

`adPop` · 560 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.5) rotate(-22deg) opacity=0`
- **70%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.08)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M066

`js` · 780 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scaleX(0)`
- **100%** · linear · `transform=none`

## M067

`cloudIn` · 1000 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) scale(0.72) rotate(-14deg) filter=blur(5px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none filter=none opacity=1`

## M068

`rise` · 600 ms · linear · fill backwards · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M069

`seal` · 400 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.2) rotate(-48deg) opacity=0`
- **65%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(1.09)`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M070

`js` · 660 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(36px) scale(0.93) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M071

`js` · 390 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(-70%) opacity=0.3`
- **100%** · linear · `transform=none opacity=1`

## M072

`js` · 390 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(100px) opacity=0.3`
- **100%** · linear · `transform=none opacity=1`

## M073

`js` · 360 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(12px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M074

`fade` · 300 ms · linear · fill both · normal · repeats 1

- **0%** · ease · `opacity=0`
- **100%** · ease · `opacity=1`

## M075

`guideIn` · 470 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(11px) scale(0.966) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M076

`js` · 370 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(16px) opacity=0.1`
- **100%** · linear · `transform=none opacity=1`

## M077

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=209.203px`
- **100%** · linear · `height=57px`

## M078

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=151.312px`
- **100%** · linear · `top=98.9219px`

## M079

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=378.516px`
- **100%** · linear · `top=173.922px`

## M080

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=187.635px`
- **100%** · linear · `height=181.844px`

## M081

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=144.172px`
- **100%** · linear · `top=66px`

## M082

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=344.853px`
- **100%** · linear · `top=265.844px`

## M083

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=186.024px`
- **100%** · linear · `height=80px`

## M084

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=16px`
- **100%** · linear · `left=6px`

## M085

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=123.233px`
- **100%** · linear · `top=6px`

## M086

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=358px`
- **100%** · linear · `width=378px`

## M087

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=319.495px`
- **100%** · linear · `top=104px`

## M088

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=142.971px`
- **100%** · linear · `height=89px`

## M089

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=77.2705px`
- **100%** · linear · `top=749px`

## M090

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=219.723px`
- **100%** · linear · `top=473px`

## M091

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=127.929px`
- **100%** · linear · `height=212.766px`

## M092

`left` · 381.078 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=8.67158px`
- **100%** · linear · `left=16px`

## M093

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=257.573px`
- **100%** · linear · `top=98.9219px`

## M094

`width` · 373.852 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=372.954px`
- **100%** · linear · `width=358px`

## M095

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=301.176px`
- **100%** · linear · `top=329.688px`

## M096

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=151.575px`
- **100%** · linear · `height=256.531px`

## M097

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=214.986px`
- **100%** · linear · `top=73px`

## M098

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=310.346px`
- **100%** · linear · `top=347.531px`

## M099

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(12.5% - 6px)`
- **100%** · linear · `left=calc(10% - 5.5px)`

## M100

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=183.766px`
- **100%** · linear · `height=50px`

## M101

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=83.3125px`
- **100%** · linear · `top=114.922px`

## M102

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=285.078px`
- **100%** · linear · `top=182.922px`

## M103

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=129.401px`
- **100%** · linear · `height=89px`

## M104

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=95.716px`
- **100%** · linear · `top=305.094px`

## M105

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=237.742px`
- **100%** · linear · `top=412.094px`

## M106

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=112.981px`
- **100%** · linear · `height=88px`

## M107

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=177.875px`
- **100%** · linear · `top=750px`

## M108

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=318.531px`
- **100%** · linear · `top=474px`

## M109

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=109.437px`
- **100%** · linear · `height=111px`

## M110

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=14.6352px`
- **100%** · linear · `left=8px`

## M111

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=255.957px`
- **100%** · linear · `top=639px`

## M112

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=360.838px`
- **100%** · linear · `width=374px`

## M113

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=344.144px`
- **100%** · linear · `top=363px`

## M114

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=109.872px`
- **100%** · linear · `height=141.094px`

## M115

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=12.8565px`
- **100%** · linear · `left=16px`

## M116

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=358.642px`
- **100%** · linear · `top=157.922px`

## M117

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=364.502px`
- **100%** · linear · `width=358px`

## M118

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=350.201px`
- **100%** · linear · `top=317.016px`

## M119

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=122.556px`
- **100%** · linear · `height=206.094px`

## M120

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=279.908px`
- **100%** · linear · `top=61px`

## M121

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=334.829px`
- **100%** · linear · `top=285.094px`

## M122

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=145.858px`
- **100%** · linear · `height=82px`

## M123

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=15.1605px`
- **100%** · linear · `left=32px`

## M124

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=221.102px`
- **100%** · linear · `top=113.953px`

## M125

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=359.64px`
- **100%** · linear · `width=326px`

## M126

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=318.822px`
- **100%** · linear · `top=213.953px`

## M127

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=193.984px`
- **100%** · linear · `height=198.5px`

## M128

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=16px`
- **100%** · linear · `left=80px`

## M129

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=85.1094px`
- **100%** · linear · `top=73px`

## M130

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=358px`
- **100%** · linear · `width=230px`

## M131

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=297.094px`
- **100%** · linear · `top=289.5px`

## M132

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=195.818px`
- **100%** · linear · `height=58px`

## M133

`left` · 203.9 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=41.0954px`
- **100%** · linear · `left=16px`

## M134

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=80.3611px`
- **100%** · linear · `top=107.344px`

## M135

`width` · 203.064 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=306.016px`
- **100%** · linear · `width=358px`

## M136

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=293.577px`
- **100%** · linear · `top=183.344px`

## M137

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=157.398px`
- **100%** · linear · `height=66px`

## M138

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=87.6053px`
- **100%** · linear · `top=759px`

## M139

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=258.119px`
- **100%** · linear · `top=483px`

## M140

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=131.893px`
- **100%** · linear · `height=57px`

## M141

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=268.047px`
- **100%** · linear · `top=91.3438px`

## M142

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=330.53px`
- **100%** · linear · `top=166.344px`

## M143

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=110.992px`
- **100%** · linear · `height=196.438px`

## M144

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=220.554px`
- **100%** · linear · `top=67px`

## M145

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=277.659px`
- **100%** · linear · `top=281.438px`

## M146

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=145.721px`
- **100%** · linear · `height=83px`

## M147

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=160.295px`
- **100%** · linear · `top=105.297px`

## M148

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=279.41px`
- **100%** · linear · `top=206.297px`

## M149

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=120.227px`
- **100%** · linear · `height=111px`

## M150

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=16px`
- **100%** · linear · `left=8px`

## M151

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=138.712px`
- **100%** · linear · `top=639px`

## M152

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=358px`
- **100%** · linear · `width=374px`

## M153

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=245.528px`
- **100%** · linear · `top=363px`

## M154

`height` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `height=117.659px`
- **100%** · linear · `height=77.2969px`

## M155

`left` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=13.8554px`
- **100%** · linear · `left=32px`

## M156

`top` · 520 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=272.827px`
- **100%** · linear · `top=101px`

## M157

`width` · 500 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `width=362.454px`
- **100%** · linear · `width=326px`

## M158

`top` · 430 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `top=283.26px`
- **100%** · linear · `top=196.297px`

## M159

`js` · 730 ms · cubic-bezier(0.36, 0.02, 0.15, 1) · fill both · normal · repeats 1

- **0%** · linear · `transform=none opacity=1`
- **53%** · linear · `opacity=0.62`
- **100%** · linear · `transform=translate(0px, 13.4297px) rotate(-28deg) scale(0.14) opacity=0`

## M160

`js` · 730 ms · cubic-bezier(0.36, 0.02, 0.15, 1) · fill both · normal · repeats 1

- **0%** · linear · `transform=none opacity=1`
- **53%** · linear · `opacity=0.62`
- **100%** · linear · `transform=translate(0px, -23.0703px) rotate(-28deg) scale(0.14) opacity=0`

## M161

`js` · 730 ms · cubic-bezier(0.36, 0.02, 0.15, 1) · fill both · normal · repeats 1

- **0%** · linear · `transform=none opacity=1`
- **53%** · linear · `opacity=0.62`
- **100%** · linear · `transform=translate(32px, 137.891px) rotate(-28deg) scale(0.14) opacity=0`

## M162

`js` · 730 ms · cubic-bezier(0.36, 0.02, 0.15, 1) · fill both · normal · repeats 1

- **0%** · linear · `transform=none opacity=1`
- **53%** · linear · `opacity=0.62`
- **100%** · linear · `transform=translate(-152px, -117.828px) rotate(-28deg) scale(0.14) opacity=0`

## M163

`js` · 580 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.25) opacity=0`
- **70%** · linear · `transform=scale(1.13) opacity=1`
- **100%** · linear · `transform=scale(1)`

## M164

`js` · 800 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=perspective(850px) rotateX(24deg) translateY(70px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M165

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(12.5% - 6px)`
- **100%** · linear · `left=calc(37.5% - 11px)`

## M166

`js` · 375 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(-32px) opacity=0.12`
- **100%** · linear · `transform=none opacity=1`

## M167

`js` · 400 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.3)`
- **50%** · linear · `transform=scale(1.25)`
- **100%** · linear · `transform=none`

## M168

`js` · 240 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.97)`
- **100%** · linear · `transform=scale(1)`

## M169

`background-color` · 220 ms · ease · fill backwards · normal · repeats 1

- **0%** · linear · `backgroundColor=rgba(0, 0, 0, 0)`
- **100%** · linear · `backgroundColor=rgb(18, 18, 18)`

## M170

`color` · 220 ms · ease · fill backwards · normal · repeats 1

- **0%** · linear · `color=rgb(18, 18, 18)`
- **100%** · linear · `color=rgb(255, 255, 255)`

## M171

`js` · 260 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.82)`
- **100%** · linear · `transform=scale(1)`

## M172

`js` · 340 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(20px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M173

`js` · 340 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateX(-20px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M174

`js` · 220 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.89)`
- **50%** · linear · `transform=scale(1.025)`
- **100%** · linear · `transform=none`

## M175

`js` · 210 ms · cubic-bezier(0.45, 0, 0.8, 0.4) · fill auto · normal · repeats 1

- **0%** · linear · `transform=none`
- **100%** · linear · `transform=translateY(105%)`

## M176

`js` · 215 ms · ease-in · fill auto · normal · repeats 1

- **0%** · linear · `opacity=1`
- **100%** · linear · `opacity=0`

## M177

`border-bottom-left-radius` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `borderBottomLeftRadius=18px`
- **100%** · linear · `borderBottomLeftRadius=22px`

## M178

`border-bottom-right-radius` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `borderBottomRightRadius=18px`
- **100%** · linear · `borderBottomRightRadius=22px`

## M179

`border-top-left-radius` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `borderTopLeftRadius=18px`
- **100%** · linear · `borderTopLeftRadius=22px`

## M180

`border-top-right-radius` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `borderTopRightRadius=18px`
- **100%** · linear · `borderTopRightRadius=22px`

## M181

`bottom` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `bottom=100px`
- **100%** · linear · `bottom=99px`

## M182

`opacity` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `opacity=0`
- **100%** · linear · `opacity=1`

## M183

`padding-bottom` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `paddingBottom=13px`
- **100%** · linear · `paddingBottom=14px`

## M184

`padding-left` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `paddingLeft=19px`
- **100%** · linear · `paddingLeft=22px`

## M185

`padding-right` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `paddingRight=19px`
- **100%** · linear · `paddingRight=22px`

## M186

`padding-top` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `paddingTop=13px`
- **100%** · linear · `paddingTop=14px`

## M187

`transform` · 320 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translate(-50%, 20px)`
- **100%** · linear · `transform=translate(-50%)`

## M188

`js` · 540 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(1.14)`
- **100%** · linear · `transform=none`

## M189

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(62.5% - 16px)`
- **100%** · linear · `left=calc(87.5% - 21px)`

## M190

`resume-net` · 490 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(20px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M191

`weave` · 3400 ms · linear · fill none · alternate · repeats loop

- **0%** · ease-in-out · `transform=none`
- **100%** · ease-in-out · `transform=scaleY(-0.95) rotate(17deg)`

## M192

`pulse-net` · 1900 ms · linear · fill none · normal · repeats loop

- **0%** · ease-out · `transform=scale(0.5) opacity=1`
- **100%** · ease-out · `transform=scale(2) opacity=0`

## M193

`rise` · 600 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(15px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M194

`transform` · 660 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=none`
- **100%** · linear · `transform=translateX(32px)`

## M195

`exit-net` · 420 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(-25px) opacity=0`

## M196

`pop` · 370 ms · linear · fill both · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=scale(0.84) opacity=0.2`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M197

`resume-net` · 550 ms · linear · fill none · normal · repeats 1

- **0%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=translateY(20px) opacity=0`
- **100%** · cubic-bezier(0.2, 0.85, 0.23, 1) · `transform=none opacity=1`

## M198

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(10% - 5.5px)`
- **100%** · linear · `left=calc(30% - 9.5px)`

## M199

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(30% - 9.5px)`
- **100%** · linear · `left=calc(50% - 13.5px)`

## M200

`js` · 500 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=rotate(-200deg)`
- **100%** · linear · `transform=none`

## M201

`js` · 300 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(6px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M202

`js` · 490 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(569px) scale(0.89) opacity=0.2`
- **100%** · linear · `transform=none opacity=1`

## M203

`js` · 590 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translate(134.5px, 7.80469px) scale(2.7) opacity=0.55`
- **100%** · linear · `transform=none opacity=1`

## M204

`js` · 480 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.78)`
- **62%** · linear · `transform=scale(1.09)`
- **100%** · linear · `transform=none`

## M205

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(10% - 5.5px)`
- **100%** · linear · `left=calc(70% - 17.5px)`

## M206

`left` · 420 ms · cubic-bezier(0.2, 0.85, 0.23, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `left=calc(70% - 17.5px)`
- **100%** · linear · `left=calc(30% - 9.5px)`

## M207

`openHome` · 2000 ms · linear · fill both · normal · repeats 1

- **0%** · ease · `opacity=1`
- **60%** · ease · `opacity=1`
- **89%** · ease · `opacity=0`
- **100%** · ease · `opacity=0`

## M208

`js` · 710 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=translateY(42px) opacity=0`
- **100%** · linear · `transform=none opacity=1`

## M209

`js` · 490 ms · cubic-bezier(0.18, 0.84, 0.22, 1) · fill backwards · normal · repeats 1

- **0%** · linear · `transform=scale(0.2)`
- **75%** · linear · `transform=scale(1.12)`
- **100%** · linear · `transform=none`
