export type Season = 'christmas' | 'winter' | 'spring' | 'summer' | 'autumn';

function Pine({ x, y, size, snow }: { x: number; y: number; size: number; snow: boolean }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <rect x="-6" y="-28" width="12" height="28" rx="3" fill="#794738"/>
    {[0, 1, 2].map(i => <g key={i} transform={`translate(0 ${-i * 39}) scale(${1 - i * .15})`}>
      <path d="M-51-23Q-19-64-6-103Q0-118 6-103Q17-66 51-23Q60-8 0-10Q-60-8-51-23" fill={i % 2 ? 'var(--pine)' : 'var(--fir)'}/>
      <path d="M0-107Q18-61 51-23Q60-9 0-10Z" fill="#062c30" opacity=".13"/>
      {snow && <path d="M-47-30Q-19-67-6-106Q0-122 6-106Q16-71 47-30Q50-17 26-28Q21-30 11-23Q-1-14-12-24Q-20-32-29-26Q-52-16-47-30" fill="var(--snow)"/>}
    </g>)}
  </g>;
}

function HolidayTree() {
  return <g transform="translate(1225 691)">
    <ellipse rx="161" ry="18" fill="var(--shade)"/>
    <Pine x={0} y={0} size={2.75} snow={false}/>
    {[-110,-208,-300,-389].map((y,i) => {
      const w = 124 - 19 * i;
      return <g key={y} transform={`translate(0 ${y})`}>
        <path d={`M${-w} 0 Q0 ${w * .59} ${w} 0`} stroke="#e5af62" strokeWidth="3" fill="none"/>
        {Array.from({ length: 9 }, (_, j) => {
          const u = (j - 4) / 4;
          return <g key={j} transform={`translate(${u * w} ${w * .295 * (1-u*u)})`}>
            <circle r="11" fill="#ffcd69" opacity=".17"/>
            <circle r="5" fill="#fff4b9" className="welcome-light" style={{ animationDelay: -(j+i)*.6+'s' }}/>
          </g>;
        })}
      </g>;
    })}
    {[[0,-404],[-36,-346],[37,-315],[-14,-243],[58,-246],[-72,-221],[23,-162],[-58,-140],[77,-126],[-95,-65],[51,-51],[-22,-58]].map(([x,y],i) =>
      <g key={y} transform={`translate(${x} ${y})`}>
        <rect x="-4" y="-15" width="8" height="7" rx="2" fill="#e0af61"/>
        <circle r="11" fill={['#f35c40','#feb449','#ff8870'][i%3]}/>
        <circle cx="-3" cy="-4" r="3" fill="#fff7d5" opacity=".8"/>
      </g>)}
    <circle cy="-440" r="65" fill="url(#welcome-halo)" className="welcome-light"/>
    <path transform="translate(0 -440)" d="M0-38L12-13 40-9 19 11 24 39 0 25-24 39-19 11-40-9-12-13Z" fill="#ffc04d" stroke="#ffdf8d" strokeWidth="4" strokeLinejoin="round"/>
    <path transform="translate(0 -440)" d="M0-38V0L40-9 12-13ZM0 0L-24 39-19 11-40-9Z" fill="#fff1a2"/>
    {[[16,-9,1], [95,12,.78],[-59,10,.62]].map(([x,y,s],i)=>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
        <rect x="-40" y="-66" width="80" height="66" rx="5" fill={['#bd3f35','#f6b84f','#e48460'][i]}/>
        <rect x="-45" y="-70" width="90" height="16" rx="4" fill={['#e0543c','#ffcc65','#ffa584'][i]}/>
        <path d="M0 0V-69C-65-104-7-112 0-69C52-111 35-56 0-69" fill="none" stroke="#ffe7b9" strokeWidth="9"/>
      </g>)}
  </g>;
}

function School({ snow, festive }: { snow: boolean; festive: boolean }) {
  const trim = snow ? 'var(--snow)' : '#f2b07f';
  return <g transform="translate(752 390)">
    <g className="welcome-smoke" fill="none" stroke="#fff6df" strokeLinecap="round" opacity=".65">
      <path d="M50 58C82 12 19 12 46-39S5-80 23-120" strokeWidth="13"/>
      <path d="M29 31Q7 8 21-14" strokeWidth="6"/>
    </g>
    <rect x="28" y="48" width="46" height="94" fill="#a34e35"/>
    <rect x="21" y="42" width="60" height="15" rx="5" fill={trim}/>
    <rect x="0" y="144" width="420" height="122" fill="#c06544"/>
    <path fill="#993e32" d="M-20 150L33 78H383L437 150Z"/>
    <path fill={trim} d="M-22 144L28 75Q31 69 41 69H380Q390 69 395 80L437 144Q443 160 425 158H-15Q-28 158-22 144"/>
    <path stroke="#753b33" strokeWidth="10" d="M-15 158H426"/>
    {[24,83,286,345].map(x => <g key={x} transform={`translate(${x} 181)`}>
      <rect width="38" height="56" rx="4" fill="url(#welcome-lamp)" stroke="#fff0c6" strokeWidth="5"/>
      <path stroke="#a55f37" strokeWidth="3" d="M19 0V56M0 26H38"/>
      <rect x="-6" y="56" width="50" height="7" rx="3" fill={trim}/>
    </g>)}
    <path fill="#e7955b" d="M139 265V99L202 43 265 99V265Z"/>
    <path fill="#fff1c6" d="M164 65V-19L202-51 240-19V65Z"/>
    <path d="M149-14L202-65 254-14Z" fill="#9f4130" stroke="#883e2d" strokeWidth="8" strokeLinejoin="round"/>
    <path d="M202-66V-103" stroke="#8e4934" strokeWidth="5"/>
    <path d="M205-104Q225-114 248-101L237-93 249-82Q222-93 205-84Z" fill="#d74335"/>
    <circle cx="202" cy="21" r="24" fill="#fff9e2" stroke="#734738" strokeWidth="5"/>
    <path d="M202 5V21L215 27" fill="none" stroke="#763628" strokeLinecap="round" strokeWidth="4"/>
    <path d="M118 128L202 56 287 128" fill="none" stroke="#8a3527" strokeWidth="25" strokeLinejoin="round"/>
    <path d="M116 118L202 45 289 118" fill="none" stroke={trim} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M166 266V202A36 36 0 0 1 238 202V266" fill="url(#welcome-lamp)" stroke="#91432a" strokeWidth="9"/>
    <path d="M202 168V266M166 205H238" stroke="#985431" strokeWidth="5"/>
    {festive && <g>
      <circle cx="202" cy="129" r="22" stroke="#2a654b" fill="none" strokeWidth="13" strokeDasharray="3 3" strokeLinecap="round"/>
      <path d="M202 146L186 137V156L202 148 219 157V137Z" fill="#c8392d"/>
      {[0,275].map(x=><g key={x} transform={`translate(${x} 151)`}>
        {Array.from({length:10},(_,j)=><circle key={j} cx={j*15} cy={Math.sin(j*.7)*6} r="4" fill={j%2?'#ffdd77':'#fff7c9'} className="welcome-light" style={{animationDelay:-j*.45+'s'}}/>)}
      </g>)}
    </g>}
    <rect x="150" y="258" width="104" height="12" rx="4" fill="#a8644a"/>
  </g>;
}

function Snowman() {
  return <g transform="translate(760 760) rotate(-6)">
    <ellipse rx="119" ry="14" fill="var(--shade)"/>
    <path d="M-49-87L-107-122M-88-110L-91-135M47-90L105-146M92-134L111-133" stroke="#804629" strokeWidth="7" strokeLinecap="round"/>
    <ellipse cy="-59" rx="79" ry="68" fill="url(#welcome-ice)"/>
    <circle cy="-157" r="64" fill="url(#welcome-ice)"/>
    <g fill="#422e2a">
      <ellipse cx="-27" cy="-158" rx="4.5" ry="6"/>
      <ellipse cx="18" cy="-158" rx="4.5" ry="6"/>
      <circle cy="-66" r="6"/><circle cy="-36" r="6"/>
    </g>
    <g fill="#ffab91"><ellipse cx="-39" cy="-143" rx="11" ry="6"/><ellipse cx="34" cy="-143" rx="11" ry="6"/></g>
    <path d="M-5-154Q8-147-5-138L-33-145Z" fill="#ee8028"/>
    <path d="M-15-132Q-6-122 6-132" fill="none" stroke="#513530" strokeWidth="4" strokeLinecap="round"/>
    <path d="M-50-109Q-51-68-80-56" stroke="#bf3829" strokeWidth="28" fill="none"/>
    <path d="M-54-104Q0-82 55-108" stroke="#db4837" strokeWidth="24" fill="none" strokeLinecap="round"/>
    <path d="M-60-100L-54-115M-39-92L-34-108M-69-81L-51-68M-80-70L-64-57" stroke="#ffc577" strokeWidth="6"/>
    <g transform="rotate(12 0 -190)">
      <path d="M-59-193Q-60-260 7-265Q59-261 64-193Z" fill="#d94734"/>
      <path d="M-46-221L-22-230-4-220 16-230 40-220 53-226" stroke="#ffce89" strokeWidth="7" fill="none"/>
      <rect x="-68" y="-209" width="140" height="28" rx="13" fill="#aa302a"/>
      <circle cx="6" cy="-268" r="19" fill="#ffefd6"/>
    </g>
  </g>;
}

export function SchoolScene({ season }: { season: Season }) {
  const festive = season === 'christmas';
  const snow = festive || season === 'winter';
  return <svg className="welcome-scene" viewBox="0 0 1440 850" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="welcome-halo"><stop stopColor="#ffe99f"/><stop offset="1" stopColor="#ffe99f" stopOpacity="0"/></radialGradient>
      <radialGradient id="welcome-ice" cx=".35" cy=".27" r=".75"><stop stopColor="#fffefa"/><stop offset=".7" stopColor="#fff7e7"/><stop offset="1" stopColor="#bcd3e4"/></radialGradient>
      <linearGradient id="welcome-lamp" x2="0" y2="1"><stop stopColor="#ffac37"/><stop offset="1" stopColor="#fff4a6"/></linearGradient>
      <linearGradient id="welcome-ground" x2="0" y2="1"><stop stopColor="var(--snow)"/><stop offset="1" stopColor="var(--ground)"/></linearGradient>
      <path id="welcome-glint" d="M0-14Q1-1 10 0Q1 1 0 14Q-1 1-10 0Q-1-1 0-14"/>
    </defs>
    <circle cx="943" cy="225" r="157" fill="url(#welcome-halo)" opacity=".7"/>
    <circle cx="943" cy="225" r="75" fill="#fff7d4"/>
    <g fill="var(--glint)">
      {[[652,239],[817,136],[1064,268],[1115,100],[1300,331],[562,478],[1362,135],[711,364],[656,106]].map(([x,y],i)=>
        <use key={x} href="#welcome-glint" transform={`translate(${x} ${y}) scale(${(i%3)*.4+.5})`} className="welcome-light" style={{animationDelay:-i*.53+'s'}}/>)}
    </g>
    <path fill="var(--far)" d="M0 685Q300 650 488 625T700 527L887 365Q903 353 922 368L1046 455 1290 312Q1300 306 1318 320L1440 401V850H0Z"/>
    <path fill="var(--near)" d="M0 642Q52 577 140 642Q380 773 636 566L758 451Q780 428 809 453L1002 555 1180 416Q1210 392 1244 422L1440 521V850H0Z"/>
    <g opacity=".45">
      {Array.from({length:27},(_,i)=><Pine key={i} x={475+i*40} y={630-40*Math.sin(i*.35)} size={.37 + (i*7%11)*.044} snow={false}/>)}
    </g>
    <path d="M0 667Q330 752 655 606T1440 546V850H0Z" fill="var(--ridge)"/>
    <Pine x={1420} y={635} size={2.14} snow={snow}/>
    <Pine x={1305} y={640} size={1.68} snow={snow}/>
    <Pine x={735} y={648} size={1.64} snow={snow}/>
    <Pine x={635} y={655} size={1.2} snow={snow}/>
    <path fill="url(#welcome-ground)" d="M0 656Q250 726 616 658Q1070 575 1440 640V850H0Z"/>
    <School snow={snow} festive={festive}/>
    <path d="M0 747Q218 674 434 708T917 656Q1198 635 1440 703V850H0Z" fill="url(#welcome-ground)"/>
    <path fill="var(--trail)" d="M927 658H985C1260 746 684 738 1023 850H634C645 725 1204 750 927 658"/>
    {festive ? <HolidayTree/> : <Pine x={1223} y={700} size={2.37} snow={snow}/>}
    {snow && <Snowman/>}
    <path fill="var(--snow)" d="M0 715Q140 696 355 781T788 850H0ZM840 850Q1250 741 1440 758V850Z"/>
    <g className="welcome-left-trees">
      <Pine x={43} y={808} size={1.48} snow={snow}/>
      <Pine x={148} y={830} size={.84} snow={snow}/>
    </g>
    <Pine x={1453} y={833} size={1.93} snow={snow}/>
    <Pine x={1365} y={862} size={1.12} snow={snow}/>
    {!snow && Array.from({ length: 64 }, (_, i) => <g key={i} transform={`translate(${(i*167)%1440} ${779 + (i*29)%70})`}>
      <path stroke="var(--pine)" strokeWidth="2" d="M0 15V0"/>
      <circle r={4+i%4} fill={i%2 ? '#fff8da':'var(--petal)'}/>
    </g>)}
  </svg>;
}
