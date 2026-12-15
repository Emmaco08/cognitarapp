let formulaTarget='question'
function renderMath(expression){
 if(!window.katex||!expression||expression.length>900)return ''
 try{return window.katex.renderToString(expression,{output:'mathml',throwOnError:true,trust:false,strict:'ignore',maxSize:8,maxExpand:200})}catch{return ''}
}
function rich(input){
 return String(input||'').split(/(\$[^$\n]+\$)/g).map((t,i)=>i%2?renderMath(t.slice(1,-1))||txt(t):txt(t).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/__([^_]+)__/g,'<u>$1</u>').replace(/~~([^~]+)~~/g,'<i>$1</i>').replace(/\n/g,'<br>')).join('')
}
const templates=[
 ['Fraction',['Numerator','Denominator'],['x+1','2'],(a,b)=>'\\frac{'+a+'}{'+b+'}'],
 ['Mixed number',['Whole','Numerator','Denominator'],['2','1','3'],(a,b,c)=>a+'\\frac{'+b+'}{'+c+'}'],
 ['Root',['Index','Expression'],['3','27'],(a,b)=>'\\sqrt['+a+']{'+b+'}'],
 ['Power',['Base','Exponent'],['x','2'],(a,b)=>'{'+a+'}^{'+b+'}'],
 ['Subscript',['Base','Index'],['a','n'],(a,b)=>'{'+a+'}_{'+b+'}'],
 ['Sum',['Lower','Upper','Expression'],['i=1','n','i^2'],(a,b,c)=>'\\sum_{'+a+'}^{'+b+'}'+c],
 ['Integral',['From','To','Expression'],['0','1','x^2\\,dx'],(a,b,c)=>'\\int_{'+a+'}^{'+b+'}'+c],
 ['Chemistry',['Chemical equation'],['2H2 + O2 -> 2H2O'],a=>'\\ce{'+a+'}'],
 ['LaTeX',['Expression'],['\\sin^2 x + \\cos^2 x'],a=>a]
]
const notation='π θ Δ α β γ Ω µ ≥ ≤ ≠ ± × ÷ ∞ ° → ∴ ∠ ≈ ∈ ∩ ∪ ∑ √'.split(' ')
