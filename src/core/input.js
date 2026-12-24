/** 输入管理：按键状态、刚按下沿、鼠标世界坐标 */

export const ACTIONS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  dodge: ['Space'],
  light: ['KeyJ'],
  heavy: ['KeyK'],
  talisman: ['KeyL'],
  parry: ['KeyF'],
  interact: ['KeyE'],
  switchTalisman: ['KeyQ'],
  horn: ['KeyH'],
  map: ['KeyM'],
  os: ['Tab'],
  pause: ['Escape'],
  confirm: ['Enter'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, pressed: false };
    this.enabled = true;

    this._onKeyDown = (e) => {
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    };
    this._onKeyUp = (e) => this.down.delete(e.code);
    this._onBlur = () => { this.down.clear(); this.pressed.clear(); this.mouse.down = false; };
    this._onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) * (this.canvas.width / rect.width);
      this.mouse.y = (e.clientY - rect.top) * (this.canvas.height / rect.height);
    };
    this._onMouseDown = () => { if (!this.mouse.down) this.mouse.pressed = true; this.mouse.down = true; };
    this._onMouseUp = () => { this.mouse.down = false; };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
  }

  isDown(action) {
    return ACTIONS[action].some((code) => this.down.has(code));
  }

  justPressed(action) {
    return ACTIONS[action].some((code) => this.pressed.has(code));
  }

  /** 返回归一化的移动向量 */
  moveVector() {
    let x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    let y = (this.isDown('down') ? 1 : 0) - (this.isDown('up') ? 1 : 0);
    const len = Math.hypot(x, y);
    if (len > 0) { x /= len; y /= len; }
    return { x, y };
  }

  /** 每帧末调用，清理「刚按下」状态 */
  endFrame() {
    this.pressed.clear();
    this.mouse.pressed = false;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
  }
}
