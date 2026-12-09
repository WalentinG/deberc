// Кубок победителей на экране итогов и на картинке итогов: содержимое <svg viewBox="0 0 24 24">.
// Строго симметричен относительно x = 12 (ручки, чаша, звезда, подставка — зеркальные пары координат).
// Цвет — currentColor (экран задаёт золотой var(--dn-warning), как корона беллы), мягкая заливка — им же с прозрачностью.

const STROKE = 'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';

export const TROPHY_SVG =
  // Ручки: от края чаши наружу и вниз, обратно к чаше.
  `<path d="M6.5 5.5H5C3.9 5.5 3.3 6.4 3.5 7.5C3.9 9.6 5.2 10.9 7.1 11.3" fill="none" ${STROKE}/>` +
  `<path d="M17.5 5.5H19C20.1 5.5 20.7 6.4 20.5 7.5C20.1 9.6 18.8 10.9 16.9 11.3" fill="none" ${STROKE}/>` +
  // Чаша.
  `<path d="M6.5 3.5H17.5V8.5C17.5 11.9 15.1 14.2 12 14.2C8.9 14.2 6.5 11.9 6.5 8.5Z" fill="currentColor" fill-opacity=".18" ${STROKE}/>` +
  // Ножка и подставка.
  `<path d="M12 14.2V17.5" fill="none" ${STROKE}/>` +
  `<rect x="8" y="17.5" width="8" height="3" rx="1.2" fill="currentColor" fill-opacity=".18" ${STROKE}/>` +
  // Звезда на чаше.
  '<path d="M12 6.2L12.62 7.75L14.28 7.86L13 8.92L13.41 10.54L12 9.65L10.59 10.54L11 8.92L9.72 7.86L11.38 7.75Z" fill="currentColor" stroke="none"/>';
