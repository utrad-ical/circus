# CIRCUS Icons

Single-color SVG icons for CIRCUS viewer tools, anatomical regions and other interface elements. Browse the [icon directory](https://github.com/utrad-ical/circus/tree/master/packages/circus-icons/icons) for available names.

## Usage

With Vite, import an SVG as an image URL.

```js
import handUrl from '@utrad-ical/circus-icons/icons/hand.svg';

const icon = new Image();
icon.src = handUrl;
icon.alt = 'Pan';
```

To match the surrounding text color, use the SVG as a CSS mask.

```css
.hand-icon {
  display: inline-block;
  width: 1em;
  height: 1em;
  background-color: currentColor;
  mask: url('@utrad-ical/circus-icons/icons/hand.svg') center / contain
    no-repeat;
}
```

The package ships the SVG files directly and requires no build step.
