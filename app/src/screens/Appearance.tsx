import { useState, type ReactNode } from 'react';
import { CheckIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import {
  APP_COLORS,
  BACKGROUNDS,
  loadAppearance,
  saveAppearance,
  TEXT_SIZES,
  type Appearance as Look,
  type AppColor,
  type Background,
  type TextSize,
} from '../lib/appearance.ts';

const COLOR_NAMES: Record<AppColor, string> = { blue: 'Blue', teal: 'Teal', violet: 'Violet', grey: 'Grey' };
const BACKGROUND_NAMES: Record<Background, string> = { black: 'Black', 'dark-blue': 'Dark blue' };
const TEXT_NAMES: Record<TextSize, string> = { normal: 'Normal', large: 'Large' };

/**
 * V1–V3 (screen 49): app colour, background and text size, kept on this device only. A choice
 * shows at once, in the preview and everywhere else. Red is never offered (V3).
 */
export function Appearance() {
  const [look, setLook] = useState<Look>(loadAppearance);

  function choose(change: Partial<Look>) {
    const next = { ...look, ...change };
    setLook(next);
    saveAppearance(next);
  }

  return (
    <SubScreen title="Appearance" back={{ to: '/settings', label: 'Back to settings' }}>
      <h1 className="subpage-title">Appearance</h1>

      {/* A graded exercise as a preview; it is only a picture of the choice, so screen readers skip it. */}
      <div className="card appearance-preview" aria-hidden="true">
        <div className="appearance-preview-row">
          <div className="appearance-preview-text">
            <span className="appearance-preview-title">What is a token?</span>
            <span>The smallest unit of text a model reads.</span>
            <span className="appearance-preview-source">Slides 2.pdf, page 4</span>
          </div>
          <span className="appearance-preview-points">6/8</span>
        </div>
        <span className="appearance-preview-button">Next exercise</span>
      </div>

      <Choices label="Colour" className="appearance-colors">
        {APP_COLORS.map((color) => (
          <Choice key={color} name="app-color" checked={look.color === color} onChoose={() => choose({ color })} className="appearance-color">
            <span className={`appearance-swatch appearance-swatch-${color}`}>{look.color === color && <CheckIcon size={18} />}</span>
            {COLOR_NAMES[color]}
          </Choice>
        ))}
      </Choices>

      <Choices label="Background">
        {BACKGROUNDS.map((background) => (
          <Choice key={background} name="app-background" checked={look.background === background} onChoose={() => choose({ background })}>
            {BACKGROUND_NAMES[background]}
          </Choice>
        ))}
      </Choices>

      <Choices label="Text size">
        {TEXT_SIZES.map((text) => (
          <Choice
            key={text}
            name="app-text"
            checked={look.text === text}
            onChoose={() => choose({ text })}
            className={text === 'large' ? 'appearance-large' : undefined}
          >
            {TEXT_NAMES[text]}
          </Choice>
        ))}
      </Choices>
    </SubScreen>
  );
}

function Choices(props: { label: string; className?: string; children: ReactNode }) {
  return (
    <fieldset className="look-group">
      <legend className="look-legend">{props.label}</legend>
      <div className={props.className ?? 'appearance-choices'}>{props.children}</div>
    </fieldset>
  );
}

/** One choice: a native radio button over the whole option, named by the option's text. */
function Choice(props: { name: string; checked: boolean; onChoose: () => void; className?: string; children: ReactNode }) {
  return (
    <label className={props.className ? `appearance-option ${props.className}` : 'appearance-option'}>
      <input type="radio" name={props.name} className="look-input" checked={props.checked} onChange={props.onChoose} />
      {props.children}
    </label>
  );
}
