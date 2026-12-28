import * as THREE from 'three';

const VALID_WEAPONS = ['twin_blades', 'greatsword', 'crossbow'];

/**
 * First-person procedural forearms & active weapon viewmodel rig attached to the camera.
 * Zero external assets, zero PointLights, zero per-frame allocations in update().
 */
export class FirstPersonView {
  constructor(camera) {
    this.camera = camera;
    this.active = false;
    this.weaponId = 'twin_blades';

    this.group = new THREE.Group();
    this.group.name = 'FirstPersonView';
    this.group.visible = false;

    // Motion rig: bobGroup sits inside group, weapon rigs sit inside bobGroup.
    this.bobGroup = new THREE.Group();
    this.bobGroup.name = 'FPV_BobRig';
    this.group.add(this.bobGroup);

    this._geometries = [];
    this._materials = [];

    // Zero-allocation animation state
    this._bobBlend = 0;
    this._bobPhase = 0;
    this._swingTimer = 0;
    this._swingDuration = 0.28;
    this._swingHand = 1; // alternates +1 (right) / -1 (left) for twin blades
    this._swingDir = 1;

    this._initMaterials();

    // Build swappable weapon viewmodel groups (each includes its own posed forearms)
    this.weapons = {
      twin_blades: this._buildTwinBlades(),
      greatsword: this._buildGreatsword(),
      crossbow: this._buildCrossbow(),
    };

    for (let i = 0; i < VALID_WEAPONS.length; i++) {
      const id = VALID_WEAPONS[i];
      const rig = this.weapons[id];
      rig.visible = id === this.weaponId;
      this.bobGroup.add(rig);
    }

    // Ensure viewmodel never frustum-culls unexpectedly when close to camera
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.frustumCulled = false;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });

    if (this.camera && typeof this.camera.add === 'function') {
      this.camera.add(this.group);
    }
  }

  _trackGeo(geo) {
    this._geometries.push(geo);
    return geo;
  }

  _trackMat(mat) {
    this._materials.push(mat);
    return mat;
  }

  _initMaterials() {
    this._matLeather = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2f231b, roughness: 0.78, metalness: 0.08 })
    );
    this._matLeatherDark = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.68, metalness: 0.14 })
    );
    this._matSleeve = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x232d39, roughness: 0.86, metalness: 0.04 })
    );
    this._matSkin = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd1a182, roughness: 0.62, metalness: 0.02 })
    );
    this._matSteel = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xbcc7d1, roughness: 0.24, metalness: 0.9 })
    );
    this._matDarkSteel = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3d4650, roughness: 0.36, metalness: 0.84 })
    );
    this._matGold = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd6a947, roughness: 0.26, metalness: 0.92 })
    );
    this._matWood = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x623d25, roughness: 0.72, metalness: 0.05 })
    );
    this._matVorpalCore = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x45f3ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 1.45,
        roughness: 0.18,
        metalness: 0.35,
      })
    );
    this._matVorpalEdge = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2fbff,
        emissive: 0x2be9ff,
        emissiveIntensity: 0.7,
        roughness: 0.12,
        metalness: 0.75,
      })
    );
    this._matString = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd8d2c5, roughness: 0.85, metalness: 0.05 })
    );
  }

  /**
   * Builds a procedural gloved forearm + dark leather cuff + skin hand.
   * Local +Y points forward along the forearm towards the knuckles (rotated into weapon space by caller).
   */
  _buildForearm(side) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? 'FPV_LeftArm' : 'FPV_RightArm';

    // Forearm sleeve
    const sleeveGeo = this._trackGeo(new THREE.CylinderGeometry(0.044, 0.056, 0.34, 10));
    const sleeve = new THREE.Mesh(sleeveGeo, this._matSleeve);
    sleeve.position.set(0, -0.17, 0);
    arm.add(sleeve);

    // Dark leather cuff / bracer
    const cuffGeo = this._trackGeo(new THREE.CylinderGeometry(0.046, 0.052, 0.13, 10));
    const cuff = new THREE.Mesh(cuffGeo, this._matLeather);
    cuff.position.set(0, -0.055, 0);
    arm.add(cuff);

    // Two dark leather straps around cuff + small brass buckle
    const strapGeo = this._trackGeo(new THREE.TorusGeometry(0.048, 0.006, 6, 12));
    const strap1 = new THREE.Mesh(strapGeo, this._matLeatherDark);
    strap1.rotation.x = Math.PI * 0.5;
    strap1.position.set(0, -0.025, 0);
    arm.add(strap1);

    const strap2 = new THREE.Mesh(strapGeo, this._matLeatherDark);
    strap2.rotation.x = Math.PI * 0.5;
    strap2.position.set(0, -0.085, 0);
    arm.add(strap2);

    const buckleGeo = this._trackGeo(new THREE.BoxGeometry(0.014, 0.018, 0.008));
    const buckle = new THREE.Mesh(buckleGeo, this._matGold);
    buckle.position.set(side * 0.049, -0.025, 0);
    arm.add(buckle);

    // Exposed wrist skin
    const wristGeo = this._trackGeo(new THREE.CylinderGeometry(0.036, 0.04, 0.035, 10));
    const wrist = new THREE.Mesh(wristGeo, this._matSkin);
    wrist.position.set(0, 0.018, 0);
    arm.add(wrist);

    // Hand palm (skin) + dark leather fingerless glove band
    const palmGeo = this._trackGeo(new THREE.BoxGeometry(0.068, 0.072, 0.036));
    const palm = new THREE.Mesh(palmGeo, this._matSkin);
    palm.position.set(0, 0.062, 0);
    arm.add(palm);

    const gloveGeo = this._trackGeo(new THREE.BoxGeometry(0.072, 0.046, 0.04));
    const glove = new THREE.Mesh(gloveGeo, this._matLeatherDark);
    glove.position.set(0, 0.056, 0);
    arm.add(glove);

    // Curled fingers (4 skin knuckles wrapping forward)
    const fingerGeo = this._trackGeo(new THREE.BoxGeometry(0.014, 0.032, 0.034));
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(fingerGeo, this._matSkin);
      finger.position.set(-0.024 + i * 0.016, 0.095, 0.014);
      finger.rotation.x = 0.55;
      arm.add(finger);
    }

    // Thumb wrapping the opposite side
    const thumbGeo = this._trackGeo(new THREE.BoxGeometry(0.018, 0.036, 0.02));
    const thumb = new THREE.Mesh(thumbGeo, this._matSkin);
    thumb.position.set(-side * 0.038, 0.068, 0.018);
    thumb.rotation.set(0.35, 0, side * 0.5);
    arm.add(thumb);

    return arm;
  }

  /**
   * 1. 'twin_blades': dual glowing cyan Vorpal curved blades.
   */
  _buildTwinBlades() {
    const root = new THREE.Group();
    root.name = 'FPV_TwinBlades';

    // Shared curved Vorpal blade geometry
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(0.028, 0);
    bladeShape.quadraticCurveTo(0.056, 0.19, 0.018, 0.42);
    bladeShape.quadraticCurveTo(-0.014, 0.28, -0.008, 0.08);
    bladeShape.closePath();

    const bladeGeo = this._trackGeo(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 1,
      })
    );
    bladeGeo.center();

    // Inner glowing energy core ribbon
    const coreShape = new THREE.Shape();
    coreShape.moveTo(0.002, 0.03);
    coreShape.lineTo(0.014, 0.03);
    coreShape.quadraticCurveTo(0.032, 0.18, 0.012, 0.34);
    coreShape.quadraticCurveTo(0.0, 0.22, 0.002, 0.03);
    const coreGeo = this._trackGeo(
      new THREE.ExtrudeGeometry(coreShape, { depth: 0.012, bevelEnabled: false })
    );
    coreGeo.center();

    const gripGeo = this._trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.14, 8));
    const guardGeo = this._trackGeo(new THREE.BoxGeometry(0.088, 0.018, 0.026));
    const pommelGeo = this._trackGeo(new THREE.OctahedronGeometry(0.018, 0));

    const makeBladeSide = (side) => {
      const pivot = new THREE.Group();
      pivot.name = side < 0 ? 'FPV_LeftBladePivot' : 'FPV_RightBladePivot';

      const arm = this._buildForearm(side);
      arm.position.set(0, -0.06, 0.06);
      arm.rotation.set(-Math.PI * 0.42, 0, side * -0.18);
      pivot.add(arm);

      const weapon = new THREE.Group();
      weapon.position.set(-side * 0.01, 0.015, -0.055);
      weapon.rotation.set(-Math.PI * 0.34, side * 0.22, side * -0.18);

      const grip = new THREE.Mesh(gripGeo, this._matLeatherDark);
      weapon.add(grip);

      const guard = new THREE.Mesh(guardGeo, this._matDarkSteel);
      guard.position.set(0, 0.072, 0);
      guard.rotation.z = side * 0.18;
      weapon.add(guard);

      const blade = new THREE.Mesh(bladeGeo, this._matVorpalEdge);
      blade.position.set(side * 0.008, 0.285, 0);
      if (side < 0) blade.scale.x = -1;
      weapon.add(blade);

      const core = new THREE.Mesh(coreGeo, this._matVorpalCore);
      core.position.set(side * 0.006, 0.255, 0);
      if (side < 0) core.scale.x = -1;
      weapon.add(core);

      const pommel = new THREE.Mesh(pommelGeo, this._matVorpalCore);
      pommel.position.set(0, -0.082, 0);
      weapon.add(pommel);

      pivot.add(weapon);
      return pivot;
    };

    this._leftBladePivot = makeBladeSide(-1);
    this._leftBladePivot.position.set(-0.27, -0.25, -0.34);
    this._leftBladePivot.rotation.set(0.08, 0.26, 0.14);

    this._rightBladePivot = makeBladeSide(1);
    this._rightBladePivot.position.set(0.27, -0.24, -0.33);
    this._rightBladePivot.rotation.set(0.1, -0.24, -0.14);

    root.add(this._leftBladePivot);
    root.add(this._rightBladePivot);
    return root;
  }

  /**
   * 2. 'greatsword': heavy silver/gold Royal Greatsword.
   */
  _buildGreatsword() {
    const root = new THREE.Group();
    root.name = 'FPV_Greatsword';

    const pivot = new THREE.Group();
    pivot.name = 'FPV_GreatswordPivot';
    pivot.position.set(0.24, -0.27, -0.36);
    pivot.rotation.set(0.08, -0.22, 0.16);
    this._greatswordPivot = pivot;

    // Right dominant forearm
    const rightArm = this._buildForearm(1);
    rightArm.position.set(0.02, -0.08, 0.09);
    rightArm.rotation.set(-Math.PI * 0.44, 0, -0.15);
    pivot.add(rightArm);

    // Left support forearm reaching across towards the lower hilt
    const leftArm = this._buildForearm(-1);
    leftArm.position.set(-0.25, -0.11, 0.11);
    leftArm.rotation.set(-Math.PI * 0.4, -0.45, 0.55);
    pivot.add(leftArm);

    // Heavy sword assembly
    const sword = new THREE.Group();
    sword.position.set(0, 0.05, -0.06);
    sword.rotation.set(-Math.PI * 0.36, 0.14, -0.08);

    // Two-handed wrapped leather grip
    const gripGeo = this._trackGeo(new THREE.CylinderGeometry(0.018, 0.021, 0.24, 10));
    const grip = new THREE.Mesh(gripGeo, this._matLeatherDark);
    sword.add(grip);

    // Gold hilt collar rings
    const ringGeo = this._trackGeo(new THREE.TorusGeometry(0.022, 0.005, 6, 12));
    const ring1 = new THREE.Mesh(ringGeo, this._matGold);
    ring1.rotation.x = Math.PI * 0.5;
    ring1.position.set(0, 0.08, 0);
    sword.add(ring1);
    const ring2 = new THREE.Mesh(ringGeo, this._matGold);
    ring2.rotation.x = Math.PI * 0.5;
    ring2.position.set(0, -0.08, 0);
    sword.add(ring2);

    // Faceted royal gold pommel
    const pommelGeo = this._trackGeo(new THREE.OctahedronGeometry(0.032, 0));
    const pommel = new THREE.Mesh(pommelGeo, this._matGold);
    pommel.position.set(0, -0.135, 0);
    pommel.scale.set(1, 1.15, 0.78);
    sword.add(pommel);

    // Ornate gold crossguard with wing quillons
    const guardGeo = this._trackGeo(new THREE.BoxGeometry(0.22, 0.032, 0.044));
    const guard = new THREE.Mesh(guardGeo, this._matGold);
    guard.position.set(0, 0.125, 0);
    sword.add(guard);

    const quillonGeo = this._trackGeo(new THREE.ConeGeometry(0.024, 0.068, 4));
    const qLeft = new THREE.Mesh(quillonGeo, this._matGold);
    qLeft.position.set(-0.125, 0.145, 0);
    qLeft.rotation.z = 0.92;
    sword.add(qLeft);
    const qRight = new THREE.Mesh(quillonGeo, this._matGold);
    qRight.position.set(0.125, 0.145, 0);
    qRight.rotation.z = -0.92;
    sword.add(qRight);

    // Broad royal silver blade
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.048, 0);
    bladeShape.lineTo(0.048, 0);
    bladeShape.lineTo(0.038, 0.58);
    bladeShape.lineTo(0, 0.73);
    bladeShape.lineTo(-0.038, 0.58);
    bladeShape.closePath();

    const bladeGeo = this._trackGeo(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.012,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 1,
      })
    );
    bladeGeo.translate(0, 0, -0.006);

    const blade = new THREE.Mesh(bladeGeo, this._matSteel);
    blade.position.set(0, 0.135, 0);
    sword.add(blade);

    // Gold central ridge / fuller inlay
    const ridgeGeo = this._trackGeo(new THREE.BoxGeometry(0.022, 0.44, 0.026));
    const ridge = new THREE.Mesh(ridgeGeo, this._matGold);
    ridge.position.set(0, 0.37, 0);
    sword.add(ridge);

    pivot.add(sword);
    root.add(pivot);
    return root;
  }

  /**
   * 3. 'crossbow': frontier steel & wood repeating crossbow.
   */
  _buildCrossbow() {
    const root = new THREE.Group();
    root.name = 'FPV_Crossbow';

    const pivot = new THREE.Group();
    pivot.name = 'FPV_CrossbowPivot';
    pivot.position.set(0.18, -0.22, -0.34);
    pivot.rotation.set(0.02, -0.08, 0);
    this._crossbowPivot = pivot;

    // Right forearm on rear pistol grip
    const rightArm = this._buildForearm(1);
    rightArm.position.set(0.02, -0.09, 0.16);
    rightArm.rotation.set(-Math.PI * 0.48, 0, -0.08);
    pivot.add(rightArm);

    // Left forearm bracing under the wooden fore-stock
    const leftArm = this._buildForearm(-1);
    leftArm.position.set(-0.18, -0.1, -0.06);
    leftArm.rotation.set(-Math.PI * 0.36, -0.52, 0.38);
    pivot.add(leftArm);

    // Wooden stock & body
    const stockGeo = this._trackGeo(new THREE.BoxGeometry(0.062, 0.072, 0.44));
    const stock = new THREE.Mesh(stockGeo, this._matWood);
    stock.position.set(0, -0.015, -0.06);
    pivot.add(stock);

    // Pistol grip
    const gripGeo = this._trackGeo(new THREE.BoxGeometry(0.042, 0.11, 0.056));
    const grip = new THREE.Mesh(gripGeo, this._matWood);
    grip.position.set(0, -0.078, 0.1);
    grip.rotation.x = 0.28;
    pivot.add(grip);

    // Frontier dark steel upper rail
    const railGeo = this._trackGeo(new THREE.BoxGeometry(0.054, 0.026, 0.42));
    const rail = new THREE.Mesh(railGeo, this._matDarkSteel);
    rail.position.set(0, 0.032, -0.09);
    pivot.add(rail);

    // Repeating bolt magazine box (mounted slightly above rear rail)
    const magGeo = this._trackGeo(new THREE.BoxGeometry(0.046, 0.058, 0.16));
    const mag = new THREE.Mesh(magGeo, this._matDarkSteel);
    mag.position.set(0, 0.072, -0.04);
    pivot.add(mag);

    const magTrimGeo = this._trackGeo(new THREE.BoxGeometry(0.05, 0.012, 0.165));
    const magTrim = new THREE.Mesh(magTrimGeo, this._matGold);
    magTrim.position.set(0, 0.096, -0.04);
    pivot.add(magTrim);

    // Brass front iron sight hood
    const sightGeo = this._trackGeo(new THREE.BoxGeometry(0.032, 0.028, 0.016));
    const sight = new THREE.Mesh(sightGeo, this._matGold);
    sight.position.set(0, 0.056, -0.27);
    pivot.add(sight);

    // Steel prod bow mount
    const mountGeo = this._trackGeo(new THREE.BoxGeometry(0.09, 0.052, 0.068));
    const mount = new THREE.Mesh(mountGeo, this._matDarkSteel);
    mount.position.set(0, 0.022, -0.28);
    pivot.add(mount);

    // Twin swept frontier steel limbs
    const limbGeo = this._trackGeo(new THREE.BoxGeometry(0.24, 0.024, 0.028));
    const limbL = new THREE.Mesh(limbGeo, this._matSteel);
    limbL.position.set(-0.13, 0.024, -0.245);
    limbL.rotation.y = 0.28;
    pivot.add(limbL);

    const limbR = new THREE.Mesh(limbGeo, this._matSteel);
    limbR.position.set(0.13, 0.024, -0.245);
    limbR.rotation.y = -0.28;
    pivot.add(limbR);

    // Bowstring segments
    const stringGeo = this._trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.26, 6));
    stringGeo.rotateZ(Math.PI * 0.5);
    const stringL = new THREE.Mesh(stringGeo, this._matString);
    stringL.position.set(-0.125, 0.034, -0.14);
    stringL.rotation.y = -0.52;
    pivot.add(stringL);

    const stringR = new THREE.Mesh(stringGeo, this._matString);
    stringR.position.set(0.125, 0.034, -0.14);
    stringR.rotation.y = 0.52;
    pivot.add(stringR);

    // Loaded bolt sitting in the groove
    const boltShaftGeo = this._trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6));
    boltShaftGeo.rotateX(Math.PI * 0.5);
    const boltShaft = new THREE.Mesh(boltShaftGeo, this._matSteel);
    boltShaft.position.set(0, 0.048, -0.18);
    pivot.add(boltShaft);

    const boltTipGeo = this._trackGeo(new THREE.ConeGeometry(0.012, 0.042, 4));
    boltTipGeo.rotateX(-Math.PI * 0.5);
    const boltTip = new THREE.Mesh(boltTipGeo, this._matVorpalCore);
    boltTip.position.set(0, 0.048, -0.36);
    pivot.add(boltTip);

    root.add(pivot);
    return root;
  }

  setActive(enabled, game) {
    this.active = Boolean(enabled);
    this.group.visible = this.active;
    if (game && game.hero && game.hero.root) {
      game.hero.root.visible = !this.active;
    }
    if (!this.active) {
      this._swingTimer = 0;
    }
  }

  setWeapon(id) {
    const nextId = VALID_WEAPONS.includes(id) ? id : 'twin_blades';
    this.weaponId = nextId;
    for (let i = 0; i < VALID_WEAPONS.length; i++) {
      const key = VALID_WEAPONS[i];
      if (this.weapons[key]) {
        this.weapons[key].visible = key === nextId;
      }
    }
  }

  triggerSwing() {
    if (this.weaponId === 'twin_blades') {
      this._swingDuration = 0.24;
      this._swingHand = -this._swingHand;
      this._swingDir = this._swingHand;
    } else if (this.weaponId === 'greatsword') {
      this._swingDuration = 0.42;
      this._swingDir = -this._swingDir;
    } else {
      this._swingDuration = 0.2;
    }
    this._swingTimer = this._swingDuration;
  }

  update(dt, time, speed = 0) {
    if (!this.active || !this.group.visible) return;

    const clampedDt = dt > 0.1 ? 0.1 : dt < 0 ? 0 : dt;
    const t = time || 0;
    const spd = speed > 0 ? speed : 0;

    // Smoothly blend idle breathing vs walk/sprint bobbing
    const targetBlend = spd > 0.25 ? (spd > 7.5 ? 1.0 : spd / 7.5) : 0.0;
    const lerpRate = clampedDt * 8.0;
    this._bobBlend += (targetBlend - this._bobBlend) * (lerpRate > 1 ? 1 : lerpRate);

    const bobFreq = 6.5 + this._bobBlend * 4.5;
    this._bobPhase += clampedDt * bobFreq;

    const breathY = Math.sin(t * 2.1) * 0.006;
    const breathX = Math.cos(t * 1.05) * 0.003;

    const bobAmp = this._bobBlend * 0.018;
    const bobX = Math.cos(this._bobPhase) * bobAmp * 1.25;
    const bobY = Math.abs(Math.sin(this._bobPhase)) * -bobAmp;
    const bobRoll = Math.sin(this._bobPhase) * this._bobBlend * 0.022;

    this.bobGroup.position.set(breathX + bobX, breathY + bobY, 0);
    this.bobGroup.rotation.set(bobY * 0.45, 0, bobRoll);

    // Compute normalized swing progress: 0 -> 1 over duration, snappy attack curve
    let swingAmount = 0;
    if (this._swingTimer > 0) {
      this._swingTimer -= clampedDt;
      if (this._swingTimer < 0) this._swingTimer = 0;
      const p = 1.0 - this._swingTimer / this._swingDuration;
      // Fast punch out (first 30%), smooth recovery (last 70%)
      swingAmount = p < 0.3 ? Math.sin((p / 0.3) * Math.PI * 0.5) : Math.cos(((p - 0.3) / 0.7) * Math.PI * 0.5);
    }

    if (this.weaponId === 'twin_blades') {
      const lAmt = this._swingHand < 0 ? swingAmount : 0;
      const rAmt = this._swingHand > 0 ? swingAmount : 0;

      this._leftBladePivot.position.set(-0.27 + lAmt * 0.14, -0.25 + lAmt * 0.08, -0.34 - lAmt * 0.16);
      this._leftBladePivot.rotation.set(0.08 - lAmt * 0.65, 0.26 - lAmt * 0.55, 0.14 - lAmt * 0.7);

      this._rightBladePivot.position.set(0.27 - rAmt * 0.14, -0.24 + rAmt * 0.08, -0.33 - rAmt * 0.16);
      this._rightBladePivot.rotation.set(0.1 - rAmt * 0.65, -0.24 + rAmt * 0.55, -0.14 + rAmt * 0.7);
    } else if (this.weaponId === 'greatsword') {
      const s = swingAmount;
      const d = this._swingDir;
      this._greatswordPivot.position.set(0.24 - s * 0.22 * (d > 0 ? 1 : 0.7), -0.27 + s * 0.06, -0.36 - s * 0.14);
      this._greatswordPivot.rotation.set(0.08 - s * 0.72, -0.22 + s * 0.95 * d, 0.16 + s * 0.85 * d);
    } else {
      // Crossbow crisp backward recoil + slight upward pitch kick
      const r = swingAmount;
      this._crossbowPivot.position.set(0.18, -0.22 + r * 0.018, -0.34 + r * 0.085);
      this._crossbowPivot.rotation.set(0.02 + r * 0.16, -0.08, 0);
    }
  }

  dispose() {
    if (this.group && this.group.parent) {
      this.group.parent.remove(this.group);
    }
    for (let i = 0; i < this._geometries.length; i++) {
      this._geometries[i].dispose();
    }
    for (let i = 0; i < this._materials.length; i++) {
      this._materials[i].dispose();
    }
    this._geometries.length = 0;
    this._materials.length = 0;
  }
}
