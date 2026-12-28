"use client";

import { useState } from "react";
import styles from "./CampusTour.module.css";

const views = [
  { role:"Teachers", heading:"From a topic to a paper.", detail:"Ask Copilot for questions, choose a destination paper and check the answers before adding the whole set. Use the same review controls in Studio and the portal." },
  { role:"Students", heading:"One question at a time.", detail:"Keep the clock in sight, flag tricky questions and check for unanswered ones before submitting. Results appear when your school releases them." },
  { role:"Admins", heading:"See who’s still writing.", detail:"Check live attempts, manage access and review submissions by class. Your school decides which accounts can sign in online." },
];

function Example({active}:{active:number}) {
  const [choice,setChoice] = useState<number|null>(null);
  const [showKey,setShowKey] = useState(false);
  if (active === 0) return <>
    <div className={styles.top}>
      <svg width="28" height="28" viewBox="0 0 36 36" fill="currentColor" aria-hidden>
        <path opacity=".52" d="M6 6L21 14L17 25Z"/><path opacity=".77" d="M3 17L17 21L12 26Z"/>
        <path d="M23 23L28 14L34 17L29 18L20 28L14 28Z M4 12L18 16L29 4L22 22L15 26Z"/>
      </svg>Copilot
    </div>
    <p className={styles.request}>Draft a question on cell biology.</p>
    <div className={styles.question}>
      <small>Biology · Section A</small>
      <strong>Which organelle produces most of a cell’s ATP?</strong>
      <button type="button" aria-expanded={showKey} onClick={()=>setShowKey(!showKey)}>{showKey ? "Hide answer −" : "View answer +"}</button>
      {showKey && <p className={styles.answer}>Mitochondrion</p>}
    </div>
  </>;
  if (active === 1) return <>
    <div className={styles.top}>Biology <small>Question 1 of 5</small></div>
    <p className={styles.prompt}>Which structure controls what enters and leaves a cell?</p>
    {["Cell wall","Cell membrane","Nucleus","Cytoplasm"].map((label,i)=>
      <button type="button" key={label} className={styles.option} aria-pressed={choice===i} onClick={()=>setChoice(i)}>
        <span>{"ABCD"[i]}</span>{label}
      </button>)}
  </>;
  return <>
    <div className={styles.top}>Live exams <small>Grade 11</small></div>
    <p className={styles.total}>24 <span>of 30 submitted</span></p>
    <div className={styles.bars} aria-hidden>{Array.from({length:30},(_,i)=>
      <span key={i} style={{animationDelay:i*18+"ms",opacity:i<24?1:.14}} />)}</div>
    {[["Submitted",24],["Writing",5],["Yet to start",1]].map(([label,count])=>
      <div className={styles.row} key={label}>{label}<b>{count}</b></div>)}
  </>;
}

export default function CampusTour() {
  const [active,setActive]=useState(0);
  return <section id="campus-tour" className={"rs-container "+styles.panel} data-rs-reveal aria-label="Explore school accounts">
    <div className={styles.copy}>
      <div className={styles.tabs} role="group" aria-label="Choose a school role">
        {views.map(({role},idx)=><button type="button" key={role} aria-pressed={idx===active} onClick={()=>setActive(idx)}>{role}</button>)}
      </div>
      <div key={active} className={styles.words} aria-live="polite">
        <h2>{views[active].heading}</h2>
        <p>{views[active].detail}</p>
      </div>
      <a href="https://portal.cognitara.net">Open school portal <span aria-hidden><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 13 13 3M3 3h10v10"/></svg></span></a>
    </div>
    <div className={styles.stage}>
      <div key={active} className={styles.card}><Example active={active}/></div>
      <small>Interactive example</small>
    </div>
  </section>;
}
