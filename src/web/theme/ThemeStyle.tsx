import { themeCss } from './tokens';

const CSS = themeCss();

/** Colour variables for every theme; React hoists this into <head>. */
export default function ThemeStyle() {
  return (
    <style href="trippack-theme" precedence="default">
      {CSS}
    </style>
  );
}
