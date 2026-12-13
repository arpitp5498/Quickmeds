import React, { useState } from 'react';
import { AlertTriangle, MapPin, Phone } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';

const AmbulanceAssistance = () => {
  const [location, setLocation] = useState('');
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  function locate() {
    if (!navigator.geolocation) { setError('Location is unavailable. Tell the operator your address or nearest landmark.'); return; }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(pos => {
      setLocation(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
      setLocating(false);
    }, () => {
      setError('Could not get your location. Tell the operator your address or nearest landmark.');
      setLocating(false);
    }, { timeout: 10000, maximumAge: 0, enableHighAccuracy: true });
  }
  return (
    <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '780px' }}>
      <Card style={{ borderTop: '4px solid #e11d48', padding: '1.5rem', marginBottom: '1.5rem' }}>
        <AlertTriangle size={36} color="#e11d48" aria-hidden="true" />
        <h1 style={{ margin: '1rem 0', fontSize: '1.75rem' }}>Emergency assistance</h1>
        <p>For a medical emergency in India, call 112 now.</p>
        <a href="tel:112" style={{ display: 'inline-flex', gap: '8px', marginTop: '1rem', minHeight: '44px', alignItems: 'center',
          background: '#be123c', color: '#fff', padding: '10px 18px', borderRadius: 'var(--radius-md)', fontWeight: 700 }}>
          <Phone size={20} aria-hidden="true" /> Call 112
        </a>
        <p style={{ marginTop: '1rem' }} role="status">Ambulance booking through QuickMeds is currently unavailable. QuickMeds has not dispatched an ambulance.</p>
        <p style={{ marginTop: '0.75rem', color: 'var(--text-muted)' }}>SOS Essentials is for medicine and essential-product delivery. Contact emergency services for urgent medical help.</p>
      </Card>
      <Card style={{ padding: '1.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '0.75rem' }}>Share your location with the operator</h2>
        <p>Keep your address and a nearby landmark ready. You can also read out your coordinates.</p>
        <Button onClick={locate} loading={locating} variant="outline" icon={MapPin} style={{ marginTop: '1rem' }}>Show my coordinates</Button>
        {location && <p role="status" style={{ marginTop: '1rem' }}>{location}</p>}
        {error && <p role="alert" style={{ marginTop: '1rem' }}>{error}</p>}
        <p style={{ marginTop: '1rem', fontSize: '0.875rem' }}>Your location stays on this page; it is not sent to a dispatch service.</p>
      </Card>
      <p style={{ marginTop: '1.25rem', fontSize: '0.875rem' }}>
        <a href="https://www.mha.gov.in/emergency-response-support-system-erss" target="_blank" rel="noreferrer">About India's official 112 emergency service</a>
      </p>
    </div>
  );
};
export default AmbulanceAssistance;
