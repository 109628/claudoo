'use strict';
// The Claudoo creature — a block-art bot mascot.
//
//  ▛▀▀▀▀▜
//  ▌◈  ◈▐
//  ▗▖  ▗▖  (walk A)
//  ▝▘  ▝▘  (walk B)
//
// 3 rows tall, 9 columns wide.

const WIDTH = 9;
const HEIGHT = 3;

const BODY = [
  ' ▛▀▀▀▀▜ ',
  ' ▌◈  ◈▐ ',
];
const FEET_WALK = [' ▗▖  ▗▖ ', ' ▝▘  ▝▘ '];
const FEET_JUMP  = '   ▖  ▗  ';

function lines(frame = 0, airborne = false) {
  const feet = airborne ? FEET_JUMP : FEET_WALK[frame % FEET_WALK.length];
  return [BODY[0], BODY[1], feet].map((s) => s.padEnd(WIDTH, ' '));
}

module.exports = { WIDTH, HEIGHT, lines };
