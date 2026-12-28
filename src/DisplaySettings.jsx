import { useId, useRef } from 'react';
import { Languages, Minus, Plus, RotateCcw, Settings, Type, Monitor, X } from 'lucide-react';
import { defaults, limits, updateDisplay, useDisplay, useTranslation } from './display.js';
import './display.css';

export function DisplaySettings({ compact = false, inline = false }) {
  const t = useTranslation();
  const display = useDisplay();
  const dialog = useRef(null);
  const heading = useId();
  const content = <>
    <div className="display-heading">
      <h2 id={heading}><Settings size={21}/>{t('Display settings')}</h2>
      {!inline && <button type="button" aria-label={t('Done')} onClick={() => dialog.current.close()}><X size={20}/></button>}
    </div>
    <div className="display-row">
      <strong><Languages size={19}/>{t('Language')}</strong>
      <div role="group" aria-label={t('Language')}>
        {['zh', 'en'].map(lang => <button type="button" key={lang} lang={lang} aria-pressed={display.language === lang}
          onClick={() => updateDisplay({ language: lang })}>{lang === 'zh' ? '中文' : 'English'}</button>)}
      </div>
    </div>
    {['ui', 'font'].map(name => {
      const label = t(name === 'ui' ? 'Interface size' : 'Font size');
      const Icon = name === 'ui' ? Monitor : Type;
      const [min, max] = limits[name];
      const value = display[name];
      return <div key={name} className="display-row">
        <strong><Icon size={19}/>{label}</strong>
        <div role="group" aria-label={label}>
          <button type="button" aria-label={t('Decrease') + ' ' + label} disabled={value <= min} onClick={() => updateDisplay({ [name]: value - 10 })}><Minus size={18}/></button>
          <span aria-live="polite">{value}%</span>
          <button type="button" aria-label={t('Increase') + ' ' + label} disabled={value >= max} onClick={() => updateDisplay({ [name]: value + 10 })}><Plus size={18}/></button>
        </div>
      </div>;
    })}
    <div className="display-footer">
      <small>{t('Applies immediately in this browser.')}</small>
      <button type="button" onClick={() => updateDisplay(defaults)}><RotateCcw size={16}/>{t('Reset')}</button>
    </div>
  </>;
  if (inline) return <section className="display-options panel">{content}</section>;
  return <>
    <button type="button" className="display-trigger" aria-label={t('Display settings')} title={t('Display settings')}
      onClick={() => dialog.current.showModal()}><Settings size={20}/>{!compact && t('Settings')}</button>
    <dialog className="display-options" aria-labelledby={heading} ref={dialog}>{content}</dialog>
  </>;
}
