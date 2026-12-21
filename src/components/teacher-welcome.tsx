import { useEffect, useState, type ReactNode } from 'react';
import { Pause, Play, Scale } from 'lucide-react';
import { SchoolScene, type Season } from './school-scene';
import './teacher-welcome.css';

const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

const seasons: Record<Season, string> = {
  christmas: 'Merry Christmas',
  winter: 'Winter Days',
  spring: 'Hello Spring',
  summer: 'Summer Days',
  autumn: 'Hello Autumn',
};

const notes = [
  '선생님의 따뜻한 한마디가 아이의 하루를 바꿔요.',
  '바쁜 하루에도 따뜻한 차 한 잔의 여유가 있기를 바라요.',
  '아이들의 작은 성장을 알아봐 주셔서 고맙습니다.',
  '오늘은 선생님께도 웃을 일이 가득했으면 좋겠어요.',
  '아이들을 기다려 주시는 그 마음에 감사드려요.',
  '선생님도 잠시 쉬어 가셔도 괜찮아요.',
  '오늘도 아이들 곁을 지켜 주셔서 고맙습니다.',
  '오늘 수업에 함께 웃는 순간이 많기를 바라요.',
  '선생님이 건넨 격려는 아이들 마음에 오래 남아요.',
];

export function welcomeFor(date: Date) {
  const parts = calendar.formatToParts(date);
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value);
  const month = part('month');
  const day = part('day');
  const season = month === 12 && day <= 25 ? 'christmas'
    : month === 12 || month < 3 ? 'winter'
    : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn';
  const dayIndex = Math.floor(Date.UTC(part('year'), month - 1, day) / 86400000);
  return { season, label: seasons[season], note: notes[dayIndex % notes.length] } as const;
}

function WelcomeBackground() {
  return <div className="welcome-weather" aria-hidden="true">
    {Array.from({ length: 44 }, (_, i) => <i key={i} style={{
      left: (i * 37 % 101) + '%', animationDelay: '-' + (i * 7.23 % 22) + 's',
      animationDuration: (13 + i % 11) + 's', width: (3 + i % 5) + 'px',
    }} />)}
  </div>;
}

// The parent owns authentication and theme preferences. The scene needs no account data.
export function TeacherWelcome({ themeControl, children }: { themeControl: ReactNode; children: ReactNode }) {
  const [today, setToday] = useState(() => welcomeFor(new Date()));
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setPaused(motion.matches);
    const updateDate = () => {
      const next = welcomeFor(new Date());
      setToday(prev => prev.season === next.season && prev.note === next.note ? prev : next);
    };
    const timer = window.setInterval(updateDate, 60000);
    document.addEventListener('visibilitychange', updateDate);
    motion.addEventListener('change', updateMotion);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateDate);
      motion.removeEventListener('change', updateMotion);
    };
  }, []);

  const playLabel = paused ? '배경 애니메이션 재생' : '배경 애니메이션 일시정지';
  return <main className="teacher-welcome" data-season={today.season} data-paused={paused}>
    <SchoolScene season={today.season} />
    <WelcomeBackground />
    <header className="welcome-header">
      <div><Scale size={27} strokeWidth={1.8} aria-hidden="true" />다니엘의 저울</div>
      <div>
        <button type="button" aria-label={playLabel} title={playLabel} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        {themeControl}
      </div>
    </header>
    <section className="welcome-copy">
      <div className="welcome-season" lang="en">
        <svg viewBox="0 0 42 30" width="42" height="30" aria-hidden="true">
          <path fill="var(--fir)" d="M24 20Q8 25 1 6Q17 5 24 20M24 17Q16 5 29 0Q34 11 24 17M26 20Q33 8 42 14Q37 25 26 20"/>
          <g fill="var(--accent)"><circle cx="20" cy="20" r="4"/><circle cx="27" cy="19" r="4"/><circle cx="25" cy="25" r="4"/></g>
        </svg>
        {today.label}
      </div>
      <h1>선생님,<br/>오늘도 <em>힘내세요!</em></h1>
      <p className="welcome-note">{today.note}</p>
      {children}
    </section>
  </main>;
}
