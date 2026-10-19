function ProblemSection() {
  return (
    <section className="landing-section" aria-labelledby="landing-value-title">
      <div className="landing-wrap">
        <div className="landing-section__intro">
          <h2 id="landing-value-title">Spend Less Time Looking. More Time Learning.</h2>
          <p>
            The same campus, with a clearer way to start a study session.
          </p>
        </div>
        <div className="landing-compare">
          <article className="landing-compare__card">
            <h3>Without Hunter Study Space Finder</h3>
            <p>Students may need to walk between buildings and manually check classrooms.</p>
          </article>
          <article className="landing-compare__card landing-compare__card--with">
            <h3>With Hunter Study Space Finder</h3>
            <p>Students can search for available rooms from one centralized interface.</p>
          </article>
        </div>
      </div>
    </section>
  )
}

export default ProblemSection
