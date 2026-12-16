// Intent boundaries for a single turn. Prior messages may identify a paper,
// but never authorize a new action or change a requested quantity.
export function isSocialTurn(text: string) {
  return /^(?:hi+|hey+|hello+|good (?:morning|afternoon|evening)|thanks(?: a lot)?|thank you)(?:[ ,!]+(?:there|copilot|again|how are you(?: doing)?))?[.?!,\s]*$/i.test(text.trim());
}

export function questionRequest(text: string) {
  const quantity = /\b(\d{1,3}|twenty(?:[ -](?:one|two|three|four|five))?|ten|fifteen|five)\s+(?:(?:more|new|extra|additional|different|original|objective|multiple[- ]choice|mcq|easy|hard|medium|short|exam|[a-z][a-z'-]*)\s+){0,6}(?:questions?|mcqs?|items?)\b/i.exec(text);
  const words = ['twenty','twenty one','twenty two','twenty three','twenty four','twenty five'];
  const value = quantity?.[1].toLowerCase().replace('-', ' ') || '';
  const count = !value ? 0 : /^\d+$/.test(value) ? Number(value) :
    value==='five'?5:value==='ten'?10:value==='fifteen'?15:20+words.indexOf(value);
  const generation = /\b(?:generate|draft|prepare|write|make|create|set|add|give me|produce)\b/i.test(text)
    && /\b(?:questions?|mcqs?|items?)\b/i.test(text)
    && !/\b(?:do not|don't|never|how (?:do|can|to)|explain how|why|instead of|without generating|review|delete|remove|replace|rewrite|edit|translate|explain these|from (?:my|the) (?:bank|file)|these questions|existing questions)\b/i.test(text);
  const newPaper = /\b(?:create|make|set up|build)\s+(?:(?:a|an|another|new|fresh)\s+){0,2}(?:exam|paper|test)\b|\b(?:for|in|to|into) (?:a |another )?new (?:exam|paper)\b/i.test(text);
  const previous = /\b(?:that|this|same|previous|last|current|just created|newly created)\s+(?:new )?(?:exam|paper|test)\b|\b(?:exam|paper|test) (?:that )?(?:i|we|you) (?:have |had )?(?:just |already )?(?:created|made|set up)|\b(?:to|into|in|for) it\b/i.test(text);
  return {count,generation,newPaper,previous};
}

export function distinctQuestions<T extends {question:string;option1:string;option2:string;option3:string;option4:string;answer:string;answer_detected?:boolean}>(items:T[],limit:number) {
  const seen=new Set<string>();
  return items.filter(q=>{
    const key=String(q.question || '').replace(/^\s*(?:Q(?:uestion)?\s*)?\d+[.)]\s+/i,'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
    const options=[q.option1,q.option2,q.option3,q.option4].map(v=>String(v||'').trim());
    if(!key || seen.has(key) || q.answer_detected===false || !/^[ABCD]$/.test(q.answer)
      || options.some(o=>!o) || new Set(options).size!==4)return false;
    seen.add(key);
    return true;
  }).slice(0,limit);
}

// The native UI renders controls separately. Preserve ordinary questions in prose.
export function separateFollowup(text:string) {
  const match = /(?:^|\s)\**follow[- ]?ups?\**\s*:\**\s*([^\n]+)\s*$/i.exec(text);
  if (!match || !match.index) return {text,question:''};
  const question = match[1].trim();
  return {text:text.slice(0,match.index).trim(),question:/^(?:would you like|shall I|should I|do you want|can I)\b.+\?$/i.test(question) && !/\bor\b/i.test(question) ? question : ''};
}

// Collect each explicit quantity independently. Never treat section indices as counts.
export function questionBatches(text:string) {
  const groups=Array.from(text.matchAll(/\b(\d{1,3}|twenty|ten|five|fifteen)\s+(?:(?!and\b|section\b|questions?\b)[a-zA-Z'-]+\s+){0,9}(?:questions?|mcqs?|items?)\b/gi));
  return groups.map(m=>Number(m[1]) || ({five:5,ten:10,fifteen:15,twenty:20} as Record<string,number>)[m[1].toLowerCase()]);
}

export function validateBatches(plan:unknown, counts:number[], sections:string[], message:string) {
  if (!Array.isArray(plan) || plan.length!==counts.length || plan.length>4) return null;
  const normalized=plan.map((b,i)=>{
    const section=String(b?.section || '').trim().slice(0,90);
    const topic=String(b?.topic || '').trim().slice(0,200);
    const known=sections.find(s=>s.toLowerCase()===section.toLowerCase());
    if (!topic || !section || Number(b?.count)!==counts[i] || counts[i]<1) return null;
    if (!known && (!/\b(?:new|create|another|add|make)\b/i.test(message) ||
        !message.toLowerCase().includes(section.toLowerCase()))) return null;
    return {count:counts[i],topic,section:known||section};
  });
  return normalized.every(b=>b!==null) ? normalized : null;
}
