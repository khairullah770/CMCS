export default function TestCSSPage() {
  return (
    <div style={{ padding: '20px', fontFamily: 'system-ui' }}>
      <h1 style={{ marginBottom: '20px' }}>CSS Test Page</h1>
      
      <div style={{ marginBottom: '30px' }}>
        <h2 style={{ fontSize: '18px', marginBottom: '10px' }}>Test 1: Page Editor Styles</h2>
        <div className="page-editor-root" style={{ position: 'relative', height: '400px' }}>
          <div className="page-editor-header">
            <div className="page-editor-header-left">
              <h2>Test Header</h2>
            </div>
            <button className="page-editor-close-btn">X</button>
          </div>
          <div className="page-editor-controls" style={{ padding: '20px' }}>
            <button className="page-editor-btn-primary">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M16 6L7.5 14.5L4 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              Primary Button
            </button>
            <button className="page-editor-btn-secondary" style={{ marginTop: '10px' }}>
              Secondary Button
            </button>
          </div>
        </div>
      </div>

      <div style={{ marginBottom: '30px' }}>
        <h2 style={{ fontSize: '18px', marginBottom: '10px' }}>Test 2: Filter Buttons</h2>
        <div className="page-editor-filter-grid" style={{ maxWidth: '400px' }}>
          <button className="page-editor-filter-btn active">Original</button>
          <button className="page-editor-filter-btn">Magic</button>
          <button className="page-editor-filter-btn">Grayscale</button>
          <button className="page-editor-filter-btn">B&W</button>
          <button className="page-editor-filter-btn">Lighten</button>
        </div>
      </div>

      <div style={{ marginBottom: '30px' }}>
        <h2 style={{ fontSize: '18px', marginBottom: '10px' }}>Test 3: Sliders</h2>
        <div style={{ maxWidth: '400px' }}>
          <div className="page-editor-section">
            <div className="page-editor-slider-header">
              <h3 className="page-editor-section-title">Brightness</h3>
              <span className="page-editor-slider-value">0</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              defaultValue="0"
              className="page-editor-slider"
            />
          </div>
        </div>
      </div>

      <div style={{ padding: '15px', background: '#f0f0f0', borderRadius: '8px' }}>
        <h3 style={{ marginBottom: '10px' }}>Expected Results:</h3>
        <ul style={{ lineHeight: '1.8' }}>
          <li>✅ Primary button should be blue with white text</li>
          <li>✅ Secondary button should have border and white background</li>
          <li>✅ Filter grid should show 3 columns</li>
          <li>✅ "Original" button should have blue background (active)</li>
          <li>✅ Slider should have blue thumb</li>
          <li>✅ All elements should be properly styled (not plain HTML)</li>
        </ul>
        
        <div style={{ marginTop: '15px', padding: '10px', background: 'white', borderRadius: '4px' }}>
          <strong>If you see plain unstyled buttons:</strong>
          <ol style={{ marginTop: '5px', paddingLeft: '20px' }}>
            <li>Restart server: Ctrl+C then <code>npm run dev:https</code></li>
            <li>Clear browser cache</li>
            <li>Hard reload this page</li>
          </ol>
        </div>
      </div>

      <div style={{ marginTop: '30px' }}>
        <a href="/" style={{ 
          display: 'inline-block',
          padding: '10px 20px',
          background: '#007aff',
          color: 'white',
          textDecoration: 'none',
          borderRadius: '8px'
        }}>
          ← Back to CMCS
        </a>
      </div>
    </div>
  );
}
