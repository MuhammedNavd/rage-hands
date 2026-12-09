interface Props {
  onBack: () => void;
}

const RULES: { key: string; title: string; body: string }[] = [
  {
    key: 'CHANCES',
    title: 'Three chances each, then you are done',
    body: 'Both players start with three chances. A landed slap costs the defender one; a loaded slap costs two; a flinch or a slow clock costs the one who caused it. Lose all three and the duel is over.',
  },
  {
    key: 'ATTACK',
    title: 'Hold to load, release to commit',
    body: 'Holding builds charge. Releasing under 180 ms is a feint — no swing, no risk. Past 180 ms the release is a commitment, and the hand is already moving.',
  },
  {
    key: 'LOADED',
    title: 'A full load takes two chances',
    body: 'Charge for 620 ms and the slap lands for two chances. It also travels further, so it takes longer to arrive: the second chance is paid for in telegraph time.',
  },
  {
    key: 'READ',
    title: 'Withdraw after the commit, not before',
    body: 'Press withdraw after the hand commits and, if your hand clears the arc in time, the swing whiffs and nobody loses a chance. Withdraw before the commit and it is a flinch.',
  },
  {
    key: 'BRACE',
    title: 'Bracing holds a loaded slap to one',
    body: 'A braced hand takes a loaded slap down from two chances to one, and a normal slap still costs one. Raise it as the arm loads, or tap it as the palm comes down — a released guard lingers a beat. The brace converts, it does not divide.',
  },
  {
    key: 'FEINT',
    title: 'A feint beats a brace',
    body: 'A braced hand cannot move. Feint into a brace and you take a chance without swinging. Three defender options, three attacker options, each beating exactly one.',
  },
  {
    key: 'CLOCK',
    title: 'Thirty seconds, or the attacker pays',
    body: 'A round with no swing runs the clock out, and the attacker forfeits a chance. Roles swap every round. First hand to take all three wins the match.',
  },
];

export default function Rules({ onBack }: Props) {
  return (
    <div className="page rules-page">
      <header className="page-head">
        <button className="ghost-btn" onClick={onBack}>← BACK</button>
        <span className="eyebrow">THE RULES OF THE TABLE</span>
      </header>

      <h1 className="page-title">Seven things<br />to know<br /><em>before</em> you sit down.</h1>

      <ol className="rule-list">
        {RULES.map((rule, i) => (
          <li key={rule.key}>
            <span className="rule-no">{String(i + 1).padStart(2, '0')}</span>
            <div>
              <span className="rule-key">{rule.key}</span>
              <h2>{rule.title}</h2>
              <p>{rule.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <footer className="page-foot">
        <p>
          Every timing above is a rule, not a suggestion: the resolver reads ticks, not pixels.
          <span> 120 Hz · fixed point · deterministic on client and server.</span>
        </p>
        <button className="btn primary" onClick={onBack}>I AM READY</button>
      </footer>
    </div>
  );
}
