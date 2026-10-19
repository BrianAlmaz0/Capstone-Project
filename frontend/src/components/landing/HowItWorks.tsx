const steps = [
  {
    title: 'Choose Your Building',
    body: "Select the Hunter College building where you'd like to study.",
    icon: (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M6 26V13l10-7 10 7v13" />
        <path d="M13 26v-7h6v7" />
      </svg>
    ),
  },
  {
    title: 'Pick Your Time',
    body: 'Choose when you need a space.',
    icon: (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="9" />
        <path d="M16 11v6l4 2" />
      </svg>
    ),
  },
  {
    title: 'Find Your Space',
    body: 'View matching classrooms through the study space search application.',
    icon: (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M8 9h16M8 16h16M8 23h10" />
      </svg>
    ),
  },
] as const

function HowItWorks() {
  return (
    <section className="landing-section" id="how-it-works" aria-labelledby="how-it-works-title">
      <div className="landing-wrap">
        <div className="landing-section__intro">
          <h2 id="how-it-works-title">Finding a Study Space Should Be Simple.</h2>
        </div>
        <ol className="landing-steps">
          {steps.map((step, index) => (
            <li className="landing-step-card" key={step.title}>
              <div className="landing-step-card__icon">{step.icon}</div>
              <p className="landing-step-card__number">Step {index + 1}</p>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export default HowItWorks
