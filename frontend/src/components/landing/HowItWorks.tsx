const steps = [
  {
    title: 'Choose Your Building',
    body: "Select the Hunter College building where you'd like to study.",
  },
  {
    title: 'Pick Your Time',
    body: 'Choose when you need a space.',
  },
  {
    title: 'Find Your Space',
    body: 'View matching classrooms through the study space search application.',
  },
] as const

function HowItWorks() {
  return (
    <section className="landing-section" id="how-it-works" aria-labelledby="how-it-works-title">
      <div className="landing-wrap">
        <div className="landing-section__intro">
          <h2 id="how-it-works-title">Find your space in three steps.</h2>
        </div>
        <ol className="landing-steps">
          {steps.map((step, index) => (
            <li className="landing-step-card" key={step.title}>
              <p className="landing-step-card__number">0{index + 1}</p>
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
