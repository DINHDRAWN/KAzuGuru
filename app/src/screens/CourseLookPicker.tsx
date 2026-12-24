import { useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router';
import { COURSE_COLORS, COURSE_ICONS } from '@kazuguru/shared';
import { COLOR_NAMES, CourseTile, ICON_NAMES, type Look } from '../components/CourseLook.tsx';
import { CheckIcon, CourseGlyph } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';

/** What Add course and Edit course give the picker: the look so far, a preview, and where to put the choice. */
export interface LookContext {
  look: Look;
  name: string;
  detail: string;
  /** The form's own path, for opening the picker by its address. */
  form: string;
  onSave: (look: Look) => void;
}

/**
 * C6 (screen 46): 10 icons and 7 colours, with a preview of the course. Save puts the choice into
 * the form, whose own button then saves the course.
 */
export function CourseLookPicker() {
  const { look, name, detail, form, onSave } = useOutletContext<LookContext>();
  const navigate = useNavigate();
  const location = useLocation();
  const [icon, setIcon] = useState(look.icon);
  const [color, setColor] = useState(look.color);

  // Back to the form it came from, so Back does not lead to the picker again.
  function close() {
    if ((location.state as { fromForm?: boolean } | null)?.fromForm) navigate(-1);
    else navigate(form, { replace: true });
  }

  return (
    <SubScreen
      title="Icon and colour"
      back={{ to: form, label: 'Back' }}
      onBack={close}
      footer={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onSave({ icon, color });
            close();
          }}
        >
          Save
        </button>
      }
    >
      <h1 className="subpage-title">Icon and colour</h1>
      <div className="look-preview">
        <CourseTile look={{ icon, color }} size="preview" />
        <div className="look-preview-text">
          <span className="look-preview-name">{name}</span>
          <span className="row-detail">{detail}</span>
        </div>
      </div>

      <fieldset className="look-group">
        <legend className="look-legend">Icon</legend>
        <div className="look-icons">
          {COURSE_ICONS.map((option) => (
            <label key={option} className={option === icon ? `look-icon course-color-${color}` : 'look-icon'}>
              <input
                type="radio"
                name="course-icon"
                className="look-input"
                aria-label={ICON_NAMES[option]}
                checked={option === icon}
                onChange={() => setIcon(option)}
              />
              <CourseGlyph icon={option} size={26} />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="look-group">
        <legend className="look-legend">Colour</legend>
        <div className="look-colors">
          {COURSE_COLORS.map((option) => (
            <label key={option} className={`look-color course-color-${option}`}>
              <input
                type="radio"
                name="course-color"
                className="look-input"
                aria-label={COLOR_NAMES[option]}
                checked={option === color}
                onChange={() => setColor(option)}
              />
              <span className="look-swatch">{option === color && <CheckIcon size={18} />}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </SubScreen>
  );
}
