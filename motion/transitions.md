# Interaction traces · V11

[Reading guide](../appmotion.md) · [Raw paths and delays](transitions.json) · [Effect definitions](effects.md)

The 51 sequences below come from local prototype actions in Chromium at 390 × 844. A trace reports newly registered effects in that interaction, including CSS effects on new elements. The start is relative to the state update. `i` starts at zero within the group. A negative start means an animation already in progress. ↻ means continuous. The tables exclude the duration of network requests, native pickers, requestAnimationFrame drawing and later asynchronous responses. Use the [written timeline](../appmotion.md) for those. Dimensions and translation distances from live measurements must be recomputed on the device. A visible overlay is the immediate state at dispatch, before dismissal completes.

## Intro to School

`intro` → `school`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › path` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.lookup › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.gateArt` | [M008 · js](effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](effects.md#m008) | 263 | 1 | 610 |
| `div.scroll › div.field` | [M008 · js](effects.md#m008) | 307 | 1 | 610 |
| `button.primary[lookup]` | [M008 · js](effects.md#m008) | 351 | 1 | 610 |
| `button.link[sheet:id]` | [M008 · js](effects.md#m008) | 395 | 1 | 610 |
| `div.glassBridge › canvas` | [M159 · js](effects.md#m159) | 0 | 1 | 730 |

## School to Login

`school` → `login`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.gateArt.personal › svg` | [M013 · turnGate](effects.md#m013) | 0 | 1 | 27000 ↻ |
| `svg › ellipse` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › ellipse` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt.personal › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `svg › path` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › path` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.welcomeBack › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `div.gateArt.personal` | [M008 · js](effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](effects.md#m008) | 263 | 1 | 610 |
| `div.field.loginField` | [M008 · js](effects.md#m008) | 307, 395 | 2 | 610 |
| `div.scroll › div.loginLabels` | [M008 · js](effects.md#m008) | 351 | 1 | 610 |
| `#caps` | [M008 · js](effects.md#m008) | 439 | 1 | 610 |
| `#loginProblem` | [M008 · js](effects.md#m008) | 483 | 1 | 610 |
| `button.primary[signin]` | [M008 · js](effects.md#m008) | 527 | 1 | 610 |
| `button.link[go:register]` | [M008 · js](effects.md#m008) | 571 | 1 | 610 |
| `div.glassBridge › div.gateArt` | [M160 · js](effects.md#m160) | 0 | 1 | 730 |

## Login to School

`login` → `school`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › path` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `div.gateArt.personal › svg` | [M013 · turnGate](effects.md#m013) | 0 | 1 | 27000 ↻ |
| `svg › ellipse` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › ellipse` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt.personal › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.lookup › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.gateArt` | [M008 · js](effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](effects.md#m008) | 263 | 1 | 610 |
| `div.scroll › div.field` | [M008 · js](effects.md#m008) | 307 | 1 | 610 |
| `button.primary[lookup]` | [M008 · js](effects.md#m008) | 351 | 1 | 610 |
| `button.link[sheet:id]` | [M008 · js](effects.md#m008) | 395 | 1 | 610 |
| `div.gateArt.personal` | [M161 · js](effects.md#m161) | 0 | 1 | 730 |

## Login to Home

`login` → `home`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `section.hero.appear.generic` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[brief:#]` | [M021 · rise](effects.md#m021) | 145, 0 | 2 | 450 |
| `button.cell.appear[score:#]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.on[nav:home] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `div.gateArt.personal › svg` | [M013 · turnGate](effects.md#m013) | 0 | 1 | 27000 ↻ |
| `svg › ellipse` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › ellipse` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt.personal › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `section.screen.dash › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `button[nav:exams]` | [M027 · js](effects.md#m027) | 100 | 1 | 440 |
| `button[nav:results]` | [M027 · js](effects.md#m027) | 145 | 1 | 440 |
| `button[go:summary]` | [M027 · js](effects.md#m027) | 190 | 1 | 440 |
| `button.cell.appear[brief:#]` | [M023 · js](effects.md#m023) | 0, 32 | 2 | 405 |
| `button.cell.appear[score:#]` | [M023 · js](effects.md#m023) | 64 | 1 | 405 |
| `div.gateArt.personal` | [M162 · js](effects.md#m162) | 0 | 1 | 730 |
| `button[nav:profile] › span.avatar` | [M163 · js](effects.md#m163) | 310 | 1 | 580 |
| `section.hero.appear.generic` | [M164 · js](effects.md#m164) | 120 | 1 | 800 |

## Home to Exams

`home` → `exams`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M165 · left](effects.md#m165) | 0 | 1 | 420 |
| `button.on[nav:exams] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.examCard[brief:#]` | [M031 · js](effects.md#m031) | 65, 120, 175 | 3 | 500 |

## Change exam filter

`exams` → `exams`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.cell.appear[score:#]` | [M021 · rise](effects.md#m021) | 80, 110, 145, 0 | 4 | 450 |
| `button.cell.appear[score:#]` | [M023 · js](effects.md#m023) | 0 + 32i | 4 | 405 |

## Exams to Brief

`exams` → `brief`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.planLine` | [M031 · js](effects.md#m031) | 65, 120, 175 | 3 | 500 |

## Brief back to Exams

`brief` → `exams`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.cell.appear[score:#]` | [M021 · rise](effects.md#m021) | 80, 110, 145, 0 | 4 | 450 |
| `button.on[nav:exams] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `button.cell.appear[score:#]` | [M023 · js](effects.md#m023) | 0 + 32i | 4 | 405 |

## Start sitting

`brief` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path.needle` | [M034 · sweepTime](effects.md#m034) | 0 | 1 | 60000 ↻ |
| `section.screen.sitting › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.option[answer:#]` | [M036 · js](effects.md#m036) | 60 + 33i | 4 | 330 |

## Choose answer

`sit` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.option.on[answer:#] › span.tiny` | [M035 · pop](effects.md#m035) | 0 | 1 | 290 |
| `div.saveLine › svg.ic` | [M167 · js](effects.md#m167) | 0 | 1 | 400 |
| `button.option.on[answer:#]` | [M168 · js](effects.md#m168) | 0 | 1 | 240 |

## Flag question

`sit` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.flagIt.on[flag]` | [M169 · background-color](effects.md#m169) | 0 | 1 | 220 |
| `button.flagIt.on[flag]` | [M170 · color](effects.md#m170) | 0 | 1 | 220 |
| `button.flagIt.on[flag]` | [M171 · js](effects.md#m171) | 0 | 1 | 260 |

## Next question

`sit` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.refbox` | [M172 · js](effects.md#m172) | 0 | 1 | 340 |
| `div.scroll › h2.stem` | [M172 · js](effects.md#m172) | 35 | 1 | 340 |
| `button.option[answer:#]` | [M172 · js](effects.md#m172) | 70 + 35i | 4 | 340 |
| `div.scroll › div.saveLine` | [M172 · js](effects.md#m172) | 210 | 1 | 340 |

## Previous question

`sit` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.option.on[answer:#] › span.tiny` | [M035 · pop](effects.md#m035) | 0 | 1 | 290 |
| `div.scroll › h2.stem` | [M173 · js](effects.md#m173) | 0 | 1 | 340 |
| `button.option[answer:#]` | [M173 · js](effects.md#m173) | 35, 105, 140 | 3 | 340 |
| `button.option.on[answer:#]` | [M173 · js](effects.md#m173) | 70 | 1 | 340 |
| `div.scroll › div.saveLine` | [M173 · js](effects.md#m173) | 175 | 1 | 340 |

## Open calculator

`sit` → `sit` · overlay `calc`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](effects.md#m010) | 0 | 1 | 550 |
| `button.functionKey[key:C]` | [M039 · rise](effects.md#m039) | 0 | 1 | 480 |
| `button.functionKey[key:±]` | [M039 · rise](effects.md#m039) | 0 | 1 | 480 |
| `button.functionKey[key:%]` | [M039 · rise](effects.md#m039) | 0 | 1 | 480 |
| `button.operator[key:÷]` | [M039 · rise](effects.md#m039) | 0 | 1 | 480 |
| `button[key:#]` | [M039 · rise](effects.md#m039) | 40, 40, 40, 80, 80, 80, 120, 120, 120, 160 | 10 | 480 |
| `button.operator[key:×]` | [M039 · rise](effects.md#m039) | 40 | 1 | 480 |
| `button.operator[key:−]` | [M039 · rise](effects.md#m039) | 80 | 1 | 480 |
| `button.operator[key:+]` | [M039 · rise](effects.md#m039) | 120 | 1 | 480 |
| `button[key:.]` | [M039 · rise](effects.md#m039) | 160 | 1 | 480 |
| `button[key:⌫]` | [M039 · rise](effects.md#m039) | 160 | 1 | 480 |
| `button.equals[key:=]` | [M039 · rise](effects.md#m039) | 160 | 1 | 480 |
| `section.sheet › div.head` | [M012 · js](effects.md#m012) | 75 | 1 | 450 |
| `div.calculatorFace` | [M012 · js](effects.md#m012) | 111 | 1 | 450 |

## Calculator input

`sit` → `sit` · overlay `calc`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button[key:#]` | [M174 · js](effects.md#m174) | 0 | 1 | 220 |

## Dismiss calculator

`sit` → `sit` · overlay `calc`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay › section.sheet` | [M175 · js](effects.md#m175) | 0 | 1 | 210 |
| `#overlay` | [M176 · js](effects.md#m176) | 0 | 1 | 215 |

## Time extension

`sit` → `sit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#notice` | [M177 · border-bottom-left-radius](effects.md#m177) | 0 | 1 | 320 |
| `#notice` | [M178 · border-bottom-right-radius](effects.md#m178) | 0 | 1 | 320 |
| `#notice` | [M179 · border-top-left-radius](effects.md#m179) | 0 | 1 | 320 |
| `#notice` | [M180 · border-top-right-radius](effects.md#m180) | 0 | 1 | 320 |
| `#notice` | [M181 · bottom](effects.md#m181) | 0 | 1 | 320 |
| `#notice` | [M182 · opacity](effects.md#m182) | 0 | 1 | 320 |
| `#notice` | [M183 · padding-bottom](effects.md#m183) | 0 | 1 | 320 |
| `#notice` | [M184 · padding-left](effects.md#m184) | 0 | 1 | 320 |
| `#notice` | [M185 · padding-right](effects.md#m185) | 0 | 1 | 320 |
| `#notice` | [M186 · padding-top](effects.md#m186) | 0 | 1 | 320 |
| `#notice` | [M187 · transform](effects.md#m187) | 0 | 1 | 320 |
| `div.examHead › div.watch` | [M188 · js](effects.md#m188) | 0 | 1 | 540 |

## Submission review

`sit` → `sit` · overlay `submit`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.reviewPaper` | [M012 · js](effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › p.irreversible` | [M012 · js](effects.md#m012) | 147 | 1 | 450 |
| `button.primary[submit]` | [M012 · js](effects.md#m012) | 183 | 1 | 450 |
| `button.flatAction[sheet:map]` | [M012 · js](effects.md#m012) | 219 | 1 | 450 |

## Submit to receipt

`sit` → `finished`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.stampBox › i` | [M040 · sendSpark](effects.md#m040) | 150 + 15i | 26 | 960 |
| `div.stampBox › div` | [M038 · seal](effects.md#m038) | 0 | 1 | 860 |
| `svg › path` | [M041 · checkIn](effects.md#m041) | 370 | 1 | 580 |
| `div.receiptContent › div.receiptCard` | [M042 · printReceipt](effects.md#m042) | 110 | 1 | 770 |
| `div.answerStrip › i.yes` | [M043 · grow](effects.md#m043) | 160 | 1 | 500 |
| `div.answerStrip › i.skip` | [M043 · grow](effects.md#m043) | 177 + 17i | 4 | 500 |
| `section.screen.receipt › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `div.receiptContent › div.stampBox` | [M031 · js](effects.md#m031) | 65 | 1 | 500 |
| `div.receiptCard › div.receiptRow` | [M031 · js](effects.md#m031) | 120, 175, 230 | 3 | 500 |

## Receipt to results

`finished` → `results`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path` | [M044 · meter](effects.md#m044) | 0 + 12i | 43 | 370 |
| `svg › path` | [M045 · meter](effects.md#m045) | 516 + 12i | 18 | 370 |
| `div.progress › span` | [M046 · grow](effects.md#m046) | 0 | 4 | 600 |
| `button.on[nav:results] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |

## Results to Profile

`results` → `profile`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M189 · left](effects.md#m189) | 0 | 1 | 420 |
| `div.printField › i` | [M029 · lineFloat](effects.md#m029) | 0 − 120i | 26 | 5000 ↻ |
| `button.profilePhoto[go:editMe]` | [M030 · seal](effects.md#m030) | 0 | 1 | 710 |
| `button.tourLaunch.replayTour[tourOpen]` | [M024 · guideIn](effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[schoolCard]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:summary]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:password]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:system]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.on[nav:profile] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.miniGroup` | [M031 · js](effects.md#m031) | 65, 120 | 2 | 500 |

## Profile to edit

`profile` → `editMe`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `#photo › span.avatar` | [M032 · seal](effects.md#m032) | 0 | 1 | 570 |
| `div.scroll › div.cell.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.cell.appear` | [M023 · js](effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.note` | [M023 · js](effects.md#m023) | 32 | 1 | 405 |

## Profile back

`editMe` → `profile`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.printField › i` | [M029 · lineFloat](effects.md#m029) | 0 − 120i | 26 | 5000 ↻ |
| `button.profilePhoto[go:editMe]` | [M030 · seal](effects.md#m030) | 0 | 1 | 710 |
| `button.tourLaunch.replayTour[tourOpen]` | [M024 · guideIn](effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[schoolCard]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:summary]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:password]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:system]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.on[nav:profile] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `div.scroll › div.miniGroup` | [M031 · js](effects.md#m031) | 65, 120 | 2 | 500 |

## Show update

`profile` → `profile` · overlay `update`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](effects.md#m010) | 0 | 1 | 550 |
| `div.medallion::before` | [M011 · beat](effects.md#m011) | 0 | 1 | 2000 ↻ |
| `div.medallion::after` | [M011 · beat](effects.md#m011) | 600 | 1 | 2000 ↻ |
| `section.sheet › div.title.appear` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `section.sheet › div.medallion` | [M012 · js](effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › span.tile` | [M012 · js](effects.md#m012) | 147 | 1 | 450 |
| `section.sheet › div.title.appear` | [M012 · js](effects.md#m012) | 183 | 1 | 450 |
| `button.primary[install]` | [M012 · js](effects.md#m012) | 219 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](effects.md#m012) | 255 | 1 | 450 |
| `button.secondary[close]` | [M012 · js](effects.md#m012) | 291 | 1 | 450 |

## Connection lost

`profile` → `profile`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#connection` | [M190 · resume-net](effects.md#m190) | 0 | 1 | 490 |
| `g.end › path` | [M191 · weave](effects.md#m191) | 0, -42, -84, -126, -168, -210.0, -252, -294.0, -336, -378, -420.0, -462, -504, -546, -588.0, -630, -672, -714.0, -756, -798, -840.0, -882, -924, -966.0, -1008, 0, -42, -84, -126, -168, -210.0, -252, -294.0, -336, -378, -420.0, -462, -504, -546, -588.0, -630, -672, -714.0, -756, -798, -840.0, -882, -924, -966.0, -1008 | 50 | 3400 ↻ |
| `g.end › circle.echo` | [M192 · pulse-net](effects.md#m192) | 0, 0 | 2 | 1900 ↻ |
| `div.netBody › h1` | [M193 · rise](effects.md#m193) | 0 | 1 | 600 |

## Online again

`profile` → `profile`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `g › g.end` | [M194 · transform](effects.md#m194) | 0, 0 | 2 | 660 |
| `#connection` | [M195 · exit-net](effects.md#m195) | 1340 | 1 | 420 |
| `svg.signalArt › g.joined` | [M196 · pop](effects.md#m196) | 300 | 1 | 370 |
| `div.netBody › h1` | [M197 · resume-net](effects.md#m197) | 0 | 1 | 550 |
| `div.netBody › p` | [M197 · resume-net](effects.md#m197) | 0 | 1 | 550 |

## Teacher Home to Papers

`home` → `papers`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M198 · left](effects.md#m198) | 0 | 1 | 420 |
| `span.paperState.onlineState::before` | [M051 · liveBlink](effects.md#m051) | 0, 0, 0 | 3 | 2000 ↻ |
| `button.cell.appear[go:import]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:jamb]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `button.on[nav:papers] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.paperTile[paper:#]` | [M053 · js](effects.md#m053) | 40 + 36i | 4 | 430 |
| `div.scroll › div.deck` | [M053 · js](effects.md#m053) | 184 | 1 | 430 |

## Open creation methods

`papers` → `papers` · overlay `create`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](effects.md#m010) | 0 | 1 | 550 |
| `button.cell.appear[go:entrance]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.methodGrid` | [M012 · js](effects.md#m012) | 111 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M012 · js](effects.md#m012) | 147 | 1 | 450 |

## Sheet to Create

`papers` → `create`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |

## Return to Papers

`create` → `papers`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.paperState.onlineState::before` | [M051 · liveBlink](effects.md#m051) | 0, 0, 0 | 3 | 2000 ↻ |
| `button.cell.appear[go:import]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:jamb]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `button.on[nav:papers] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `button.paperTile[paper:#]` | [M053 · js](effects.md#m053) | 40 + 36i | 4 | 430 |
| `div.scroll › div.deck` | [M053 · js](effects.md#m053) | 184 | 1 | 430 |

## Papers to Copilot

`papers` → `copilot`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen.pilot.conversation › nav.nav::before` | [M199 · left](effects.md#m199) | 0 | 1 | 420 |
| `div.top.aiBar › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[planWizard]` | [M068 · rise](effects.md#m068) | 0 | 1 | 600 |
| `button.starter[skill:readiness]` | [M068 · rise](effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:brief]` | [M068 · rise](effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:remediate]` | [M068 · rise](effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](effects.md#m070) | 0 | 1 | 660 |

## Copilot to library

`copilot` → `library`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[newChat]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[commands]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:favorites]` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `#app › section.screen` | [M071 · js](effects.md#m071) | 0 | 1 | 390 |
| `button.cell.appear[newChat]` | [M023 · js](effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[commands]` | [M023 · js](effects.md#m023) | 32 | 1 | 405 |
| `button.cell.appear[go:favorites]` | [M023 · js](effects.md#m023) | 64 | 1 | 405 |

## Library back

`library` → `copilot`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[planWizard]` | [M068 · rise](effects.md#m068) | 0 | 1 | 600 |
| `button.starter[skill:readiness]` | [M068 · rise](effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:brief]` | [M068 · rise](effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:remediate]` | [M068 · rise](effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](effects.md#m070) | 0 | 1 | 660 |

## Copilot to tools

`copilot` → `toolbox`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `#app › section.screen` | [M072 · js](effects.md#m072) | 0 | 1 | 390 |
| `button.toolRow[skill:web]` | [M073 · js](effects.md#m073) | 0 | 1 | 360 |
| `button.toolRow[skill:brief]` | [M073 · js](effects.md#m073) | 38 | 1 | 360 |
| `button.toolRow[skill:remediate]` | [M073 · js](effects.md#m073) | 76 | 1 | 360 |
| `button.toolRow[skill:brief-parent]` | [M073 · js](effects.md#m073) | 114 | 1 | 360 |
| `button.toolRow[skill:remarks]` | [M073 · js](effects.md#m073) | 152 | 1 | 360 |
| `button.toolRow[skill:doctor]` | [M073 · js](effects.md#m073) | 190 | 1 | 360 |
| `button.toolRow[skill:forensics]` | [M073 · js](effects.md#m073) | 228 | 1 | 360 |
| `button.toolRow[skill:at-risk]` | [M073 · js](effects.md#m073) | 266 | 1 | 360 |
| `button.toolRow[skill:invigilate]` | [M073 · js](effects.md#m073) | 304 | 1 | 360 |
| `button.toolRow[skill:compare]` | [M073 · js](effects.md#m073) | 342 | 1 | 360 |
| `button.toolRow[skill:promote]` | [M073 · js](effects.md#m073) | 380 | 1 | 360 |

## Tools back

`toolbox` → `copilot`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[planWizard]` | [M068 · rise](effects.md#m068) | 0 | 1 | 600 |
| `button.starter[skill:readiness]` | [M068 · rise](effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:brief]` | [M068 · rise](effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:remediate]` | [M068 · rise](effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](effects.md#m070) | 0 | 1 | 660 |

## Open attachments

`copilot` → `attachView`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:favorites]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[contextPaper:#]` | [M021 · rise](effects.md#m021) | 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[go:favorites]` | [M023 · js](effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[contextPaper:#]` | [M023 · js](effects.md#m023) | 32 + 32i | 4 | 405 |

## Refresh suggestions

`copilot` → `copilot`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.starter[skill:generate]` | [M068 · rise](effects.md#m068) | 0 | 1 | 600 |
| `button.starter[quick:compare]` | [M068 · rise](effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:invigilate]` | [M068 · rise](effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:at-risk]` | [M068 · rise](effects.md#m068) | 180 | 1 | 600 |
| `button.circle.tiny[moreIdeas] › svg.ic` | [M200 · js](effects.md#m200) | 0 | 1 | 500 |

## Ask Copilot

`copilot` → `copilot`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.circle.send.halt[cancelWork]` | [M069 · seal](effects.md#m069) | 0 | 1 | 400 |
| `div.workStatus › b` | [M201 · js](effects.md#m201) | 0 | 1 | 300 |
| `#thinking › div.bubble` | [M202 · js](effects.md#m202) | 0 | 1 | 490 |
| `canvas.dots.microDots` | [M203 · js](effects.md#m203) | 0 | 1 | 590 |

## Admin Home to Manage access

`home` → `cloud`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `svg › path` | [M064 · adDial](effects.md#m064) | 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210, 220, 230, 240, 250, 260, 270, 280, 290, 300, 310, 320, 330, 340, 350.0, 360, 370, 380, 390, 400, 410.0, 420, 430, 440, 450, 460, 470.0, 480, 490, 500, 510, 520, 530, 540, 550, 560, 570.0, 580, 0 | 60 | 580 |
| `button.cell.appear[noticeDialog]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[copyId]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:billing]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:backups]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:importStatus]` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adCard` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](effects.md#m063) | 38, 76 | 2 | 475 |

## Pause access dialog

`cloud` → `cloud` · overlay `adConfirm`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › span.adSeal` | [M065 · adPop](effects.md#m065) | 0 | 1 | 560 |
| `section.sheet › div.head` | [M012 · js](effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › span.adSeal` | [M012 · js](effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › p` | [M012 · js](effects.md#m012) | 147 | 1 | 450 |
| `button.primary[setPower:#]` | [M012 · js](effects.md#m012) | 183 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](effects.md#m012) | 219 | 1 | 450 |
| `button.secondary[close]` | [M012 · js](effects.md#m012) | 255 | 1 | 450 |

## Confirm access change

`cloud` → `cloud`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#notice` | [M182 · opacity](effects.md#m182) | 0 | 1 | 320 |
| `#notice` | [M187 · transform](effects.md#m187) | 0 | 1 | 320 |
| `button[power:#]` | [M204 · js](effects.md#m204) | 0 | 1 | 480 |

## Manage access back

`cloud` → `home`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.adSignal::before` | [M062 · adPing](effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[go:pendingList]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:decisions]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:warnings]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.dash › div.scroll` | [M166 · js](effects.md#m166) | 0 | 1 | 375 |
| `button.adShortcut[go:live]` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:entrance]` | [M063 · js](effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:reports]` | [M063 · js](effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:analytics]` | [M063 · js](effects.md#m063) | 114 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](effects.md#m063) | 152 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](effects.md#m063) | 190, 228, 266 | 3 | 475 |
| `div.scroll › div.adStats` | [M063 · js](effects.md#m063) | 304 | 1 | 475 |

## Admin Home to People

`home` → `people`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M205 · left](effects.md#m205) | 0 | 1 | 420 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.adStrip[go:pendingList]` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `button.adPerson[personOpen:#]` | [M063 · js](effects.md#m063) | 38 + 38i | 4 | 475 |

## Directory to teachers

`people` → `people`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.adPerson[personOpen:#]` | [M063 · js](effects.md#m063) | 0, 38, 76 | 3 | 475 |

## Directory to admins

`people` → `people`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.adPerson[personOpen:#]` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |

## Directory to Papers

`people` → `papers`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M206 · left](effects.md#m206) | 0 | 1 | 420 |
| `span.adState.adOn::before` | [M062 · adPing](effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.cell.appear[go:attempts]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:live]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:releases]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `button.on[nav:papers] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `button.adStrip.inverse[go:entrance]` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](effects.md#m063) | 38 + 38i | 4 | 475 |
| `div.scroll › div.adList` | [M063 · js](effects.md#m063) | 190 | 1 | 475 |

## Admin Papers to Common Entrance

`papers` → `entrance`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[openEntry:#]` | [M021 · rise](effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:entryInsights]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:delegates]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:ceSettings]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[openEntry:#]` | [M023 · js](effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adBanner` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:decisions]` | [M063 · js](effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:cutoff]` | [M063 · js](effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:merit]` | [M063 · js](effects.md#m063) | 114 | 1 | 475 |
| `button.adShortcut[go:ceLive]` | [M063 · js](effects.md#m063) | 152 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](effects.md#m063) | 190, 228 | 2 | 475 |

## Sign out to Login

`entrance` → `login`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.gateArt.personal › svg` | [M013 · turnGate](effects.md#m013) | 0 | 1 | 27000 ↻ |
| `svg › ellipse` | [M004 · etch](effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › ellipse` | [M005 · inkShift](effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt.personal › span` | [M006 · seal](effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.welcomeBack › div.scroll` | [M007 · js](effects.md#m007) | 0 | 1 | 375 |
| `div.gateArt.personal` | [M008 · js](effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](effects.md#m008) | 263 | 1 | 610 |
| `div.field.loginField` | [M008 · js](effects.md#m008) | 307, 395 | 2 | 610 |
| `div.scroll › div.loginLabels` | [M008 · js](effects.md#m008) | 351 | 1 | 610 |
| `#caps` | [M008 · js](effects.md#m008) | 439 | 1 | 610 |
| `#loginProblem` | [M008 · js](effects.md#m008) | 483 | 1 | 610 |
| `button.primary[signin]` | [M008 · js](effects.md#m008) | 527 | 1 | 610 |
| `button.link[go:register]` | [M008 · js](effects.md#m008) | 571 | 1 | 610 |

## Warm launch Student

`home` → `home`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `section.hero.appear.generic` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[brief:#]` | [M021 · rise](effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[score:#]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.on[nav:home] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `div.replay` | [M207 · openHome](effects.md#m207) | 0 | 1 | 2000 |
| `section.screen.dash › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `button[nav:exams]` | [M027 · js](effects.md#m027) | 100 | 1 | 440 |
| `button[nav:results]` | [M027 · js](effects.md#m027) | 145 | 1 | 440 |
| `button[go:summary]` | [M027 · js](effects.md#m027) | 190 | 1 | 440 |
| `section.screen.dash › div.scroll` | [M208 · js](effects.md#m208) | 1460 | 1 | 710 |
| `button[nav:profile] › span.avatar` | [M209 · js](effects.md#m209) | 1380 | 1 | 490 |
| `button.cell.appear[brief:#]` | [M023 · js](effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[score:#]` | [M023 · js](effects.md#m023) | 32 | 1 | 405 |

## Warm launch Teacher

`home` → `home`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `div.hero.teachHero › div.folio` | [M047 · driftPaper](effects.md#m047) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M048 · spreadPaper](effects.md#m048) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M049 · spreadPaper](effects.md#m049) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M050 · spreadPaper](effects.md#m050) | 0 | 1 | 6000 ↻ |
| `span.pulseDot::before` | [M051 · liveBlink](effects.md#m051) | 0 | 1 | 2000 ↻ |
| `span.paperState.onlineState::before` | [M051 · liveBlink](effects.md#m051) | 0, 0 | 2 | 2000 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `div.replay` | [M207 · openHome](effects.md#m207) | 0 | 1 | 2000 |
| `section.screen.dash › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `button[nav:papers]` | [M027 · js](effects.md#m027) | 100 | 1 | 440 |
| `button[nav:classes]` | [M027 · js](effects.md#m027) | 145 | 1 | 440 |
| `button[go:reports]` | [M027 · js](effects.md#m027) | 190 | 1 | 440 |
| `button.monitorLink[go:live]` | [M053 · js](effects.md#m053) | 40 | 1 | 430 |
| `button.paperTile[paper:#]` | [M053 · js](effects.md#m053) | 76, 112, 148 | 3 | 430 |
| `section.screen.dash › div.scroll` | [M208 · js](effects.md#m208) | 1460 | 1 | 710 |
| `button[nav:profile] › span.avatar` | [M209 · js](effects.md#m209) | 1380 | 1 | 490 |

## Warm launch Admin

`home` → `home`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.adSignal::before` | [M062 · adPing](effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[go:pendingList]` | [M021 · rise](effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:decisions]` | [M021 · rise](effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:warnings]` | [M021 · rise](effects.md#m021) | 80 | 1 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `div.replay` | [M207 · openHome](effects.md#m207) | 0 | 1 | 2000 |
| `section.screen.dash › div.scroll` | [M022 · js](effects.md#m022) | 0 | 1 | 375 |
| `section.screen.dash › div.scroll` | [M208 · js](effects.md#m208) | 1460 | 1 | 710 |
| `button[nav:profile] › span.avatar` | [M209 · js](effects.md#m209) | 1380 | 1 | 490 |
| `button.adShortcut[go:live]` | [M063 · js](effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:entrance]` | [M063 · js](effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:reports]` | [M063 · js](effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:analytics]` | [M063 · js](effects.md#m063) | 114 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](effects.md#m063) | 152 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](effects.md#m063) | 190, 228, 266 | 3 | 475 |
| `div.scroll › div.adStats` | [M063 · js](effects.md#m063) | 304 | 1 | 475 |
