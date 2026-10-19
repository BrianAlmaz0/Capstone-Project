const features = [
  {
    title: 'Building-Based Search',
    body: 'Find study spaces in the building that works best for you.',
  },
  {
    title: 'Time-Based Search',
    body: 'Search based on your preferred study time.',
  },
  {
    title: 'Organized Room Results',
    body: 'View matching classrooms in a clear, easy-to-navigate interface.',
  },
] as const

function FeaturesSection() {
  return (
    <section
      className="landing-section landing-section--lavender"
      id="features"
      aria-labelledby="features-title"
    >
      <div className="landing-wrap">
        <div className="landing-section__intro">
          <h2 id="features-title">Built for the Way Hunter Students Study.</h2>
        </div>
        <ul className="landing-features">
          {features.map((feature) => (
            <li className="landing-feature-card" key={feature.title}>
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default FeaturesSection
