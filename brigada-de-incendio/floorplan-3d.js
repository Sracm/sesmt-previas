// ============================================================================
// MAQUETE 3D ARQUITETÔNICA — BRIGADA DE INCÊNDIO EXPRESSO PLANALTO (UX PRO)
// Digital Twin interativo com piso industrial demarcado NR-23, tipografia
// pintada no piso (zero poluição visual), ônibus 3D detalhados, ilha diesel,
// extintores 3D com demarcação de piso e anel pulsante, setas 3D animadas de
// rota de fuga, câmera cinematográfica suave (fly-to) e Modo Emergência Noturno!
// ============================================================================

const Floorplan3D = (() => {
  let renderer = null;
  let scene = null;
  let camera = null;
  let animId = null;
  let mountEl = null;

  // Smooth interpolated camera orbit state (current -> goal)
  let cur = { theta: -0.44, phi: 0.88, radius: 88, tx: 0, tz: 2 };
  let goal = { theta: -0.44, phi: 0.88, radius: 88, tx: 0, tz: 2 };
  let autoRotate = false;
  let emergencyNightMode = false;
  let showLabels = true;

  // Pointer & hover state
  let isDragging = false;
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  let hoveredId = null;

  // Scene references
  let layers = {};
  let labelSprites = [];
  let clickableMeshes = [];
  let extGroupsById = {};
  let pulsingRings = [];
  let routeArrows = [];
  let beaconBeam = null;
  let lights = {};
  let onSelectCallback = null;
  let hoverTooltipEl = null;

  function pctToWorld(xPct, yPct) {
    return {
      x: ((xPct / 100) - 0.5) * 100,
      z: ((yPct / 100) - 0.5) * 62
    };
  }

  function svgToWorld(sx, sy) {
    return {
      x: (sx / 10) - 50,
      z: (sy / 10) - 31
    };
  }

  // Painted architectural floor label (flat on the floor — zero floating clutter!)
  function makeFloorTextPlane(title, subtitle, widthWorld, heightWorld, accentHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle left accent bar
    ctx.fillStyle = accentHex;
    ctx.fillRect(14, 24, 10, 108);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.font = '800 40px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title, 38, 26);

    if (subtitle) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.75)';
      ctx.font = '600 24px "JetBrains Mono", monospace';
      ctx.fillText(subtitle, 38, 84);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(widthWorld, heightWorld), mat);
    plane.rotation.x = -Math.PI / 2;
    return plane;
  }

  // Crisp compact auto-sized floating pill sprite
  function makeCompactPill(text, bgColor, textColor = '#FFFFFF', heightWorld = 2.0, borderColor = '#FFFFFF') {
    const canvas = document.createElement('canvas');
    const measure = canvas.getContext('2d');
    const fontStr = '800 34px "Plus Jakarta Sans", Inter, sans-serif';
    measure.font = fontStr;
    const tw = measure.measureText(text).width;
    canvas.width = Math.max(150, Math.ceil(tw + 60));
    canvas.height = 88;

    const ctx = canvas.getContext('2d');
    const r = 24;
    ctx.beginPath();
    ctx.moveTo(r + 5, 6);
    ctx.lineTo(canvas.width - r - 5, 6);
    ctx.quadraticCurveTo(canvas.width - 5, 6, canvas.width - 5, r + 6);
    ctx.lineTo(canvas.width - 5, canvas.height - r - 6);
    ctx.quadraticCurveTo(canvas.width - 5, canvas.height - 6, canvas.width - r - 5, canvas.height - 6);
    ctx.lineTo(r + 5, canvas.height - 6);
    ctx.quadraticCurveTo(5, canvas.height - 6, 5, canvas.height - r - 6);
    ctx.lineTo(5, r + 6);
    ctx.quadraticCurveTo(5, 6, r + 5, 6);
    ctx.closePath();

    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = fontStr;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const aspect = canvas.width / canvas.height;
    sprite.scale.set(heightWorld * aspect, heightWorld, 1);
    sprite.renderOrder = 25;
    return sprite;
  }

  // Cached real-photo textures for Urbano Itaquá (Marcopolo Torino) 3D buses
  let itaquaBusMaterialsCache = null;
  function getItaquaBusMaterials() {
    if (itaquaBusMaterialsCache) return itaquaBusMaterialsCache;
    const loader = new THREE.TextureLoader();
    const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    const loadTex = (url) => {
      const t = loader.load(url);
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = maxAniso;
      return t;
    };

    const ver = 'v=bus-itaqua-1';
    const texFront = loadTex(`assets/onibus-itaqua-frente.jpg?${ver}`);
    const texRear  = loadTex(`assets/onibus-itaqua-traseira.jpg?${ver}`);
    const texRoof  = loadTex(`assets/onibus-itaqua-teto.jpg?${ver}`);
    const texRight = loadTex(`assets/onibus-itaqua-lateral-dir.jpg?${ver}`);
    const texLeft  = loadTex(`assets/onibus-itaqua-lateral-esq.jpg?${ver}`);

    const matOpts = (map, roughness = 0.28, metalness = 0.12) =>
      new THREE.MeshStandardMaterial({ map, roughness, metalness });

    // BoxGeometry material order: [+x front, -x rear, +y roof, -y bottom, +z right side, -z left side]
    itaquaBusMaterialsCache = [
      matOpts(texFront, 0.22, 0.16),
      matOpts(texRear,  0.30, 0.12),
      matOpts(texRoof,  0.35, 0.10),
      new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.9 }),
      matOpts(texRight, 0.26, 0.14),
      matOpts(texLeft,  0.26, 0.14)
    ];
    return itaquaBusMaterialsCache;
  }

  // Detailed Real-Photo Urbano Itaquá (Marcopolo Torino) 3D Bus
  function createBus3D() {
    const g = new THREE.Group();
    const mats = getItaquaBusMaterials();

    // True-to-photo proportions matching lateral texture aspect (1281x334 = 3.835:1)
    const busLen = 11.5;
    const busH = 3.0;
    const busW = 2.68;

    // Ground contact shadow plane under chassis
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(busLen + 0.9, busW + 0.9),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.24, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.04;
    g.add(shadowPlane);

    // Main photo-textured bus body
    const body = new THREE.Mesh(new THREE.BoxGeometry(busLen, busH, busW), mats);
    body.position.y = 0.42 + busH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Subtle sculpted roof brow & ventilation pods matching real Marcopolo Torino
    const roofTrim = new THREE.Mesh(
      new THREE.BoxGeometry(busLen - 0.35, 0.14, busW - 0.22),
      new THREE.MeshStandardMaterial({ color: 0x256EB0, roughness: 0.35, metalness: 0.15 })
    );
    roofTrim.position.y = 0.42 + busH + 0.05;
    g.add(roofTrim);

    // Silver front roof cap fairing
    const frontCap = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.16, busW - 0.2),
      new THREE.MeshStandardMaterial({ color: 0xBCC4CE, roughness: 0.3, metalness: 0.25 })
    );
    frontCap.position.set(busLen / 2 - 1.45, 0.42 + busH + 0.06, 0);
    g.add(frontCap);

    // Low-profile roof hatches / vents
    [-3.1, 0.4, 2.5].forEach(vx => {
      const vent = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.16, 1.05),
        new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.4 })
      );
      vent.position.set(vx, 0.42 + busH + 0.16, 0);
      g.add(vent);
    });

    // External 3D side mirrors on front pillars
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.4 });
    [-1, 1].forEach(side => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.34), mirrorMat);
      arm.position.set(busLen / 2 + 0.14, 2.88, side * (busW / 2 + 0.14));
      g.add(arm);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.18), mirrorMat);
      housing.position.set(busLen / 2 + 0.32, 2.66, side * (busW / 2 + 0.26));
      g.add(housing);
    });

    // Subtle emissive headlight & taillight accents (glow gently in Night Mode too)
    const headMat = new THREE.MeshBasicMaterial({ color: 0xFEF9C3, transparent: true, opacity: 0.85 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xEF4444, transparent: true, opacity: 0.85 });
    [-0.95, 0.95].forEach(wz => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.36), headMat);
      hl.position.set(busLen / 2 + 0.02, 1.06, wz);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.18), tailMat);
      tl.position.set(-busLen / 2 - 0.02, 1.25, wz * 1.15);
      g.add(tl);
    });

    // 3D Rubber Tires + Silver Rims aligned precisely to the real photo wheel arches!
    // In lateral texture: rear wheel u ≈ 0.283 (-2.50), front wheel u ≈ 0.772 (+3.13)
    const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.44, 18);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88 });
    const rimGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.47, 14);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, metalness: 0.72, roughness: 0.24 });
    [[-2.50, -(busW / 2 - 0.16)], [-2.50, (busW / 2 - 0.16)], [3.13, -(busW / 2 - 0.16)], [3.13, (busW / 2 - 0.16)]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.56, wz);
      w.castShadow = true;
      g.add(w);
      const r = new THREE.Mesh(rimGeo, rimMat);
      r.rotation.x = Math.PI / 2;
      r.position.set(wx, 0.56, wz);
      g.add(r);
    });

    return g;
  }

  // Stylized low-poly architectural tree for the external safe plaza
  function createTree3D(scale = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22 * scale, 0.32 * scale, 2.2 * scale, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350F, roughness: 0.9 })
    );
    trunk.position.y = 1.1 * scale;
    trunk.castShadow = true;
    g.add(trunk);

    const foliage = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.75 * scale, 1),
      new THREE.MeshStandardMaterial({ color: 0x16A34A, roughness: 0.75 })
    );
    foliage.position.y = 3.1 * scale;
    foliage.castShadow = true;
    g.add(foliage);
    return g;
  }

  // Architectural glass-concrete wall with clean dark cornice
  function addWallSegment(group, x1, y1, x2, y2, height = 5.0, thickness = 0.42, color = 0x334155, opacity = 0.26) {
    const p1 = svgToWorld(x1, y1);
    const p2 = svgToWorld(x2, y2);
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(len, height, thickness),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.25, metalness: 0.1 })
    );
    wall.position.set((p1.x + p2.x) / 2, height / 2 + 0.2, (p1.z + p2.z) / 2);
    wall.rotation.y = -angle;
    group.add(wall);

    // Baseboard curb
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.4, thickness + 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.6 })
    );
    curb.position.set((p1.x + p2.x) / 2, 0.35, (p1.z + p2.z) / 2);
    curb.rotation.y = -angle;
    group.add(curb);

    // Crisp architectural top cornice
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.16, thickness + 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0F1F44, roughness: 0.35, metalness: 0.3 })
    );
    cap.position.set((p1.x + p2.x) / 2, height + 0.26, (p1.z + p2.z) / 2);
    cap.rotation.y = -angle;
    group.add(cap);
  }

  // Clean Epoxy Industrial Floor Slab + Painted Floor Typography + Colored Border Strip
  function addSectorFloor(group, sx, sy, sw, sh, tintColor, borderHex, title, subtitle) {
    const cx = (sx + sw / 2) / 10 - 50;
    const cz = (sy + sh / 2) / 10 - 31;
    const w = sw / 10 - 0.35;
    const d = sh / 10 - 0.35;

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.22, d),
      new THREE.MeshStandardMaterial({ color: tintColor, roughness: 0.55, metalness: 0.06 })
    );
    slab.position.set(cx, 0.11, cz);
    slab.receiveShadow = true;
    group.add(slab);

    // Subtle colored safety line along top edge of sector
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.8, 0.05, 0.35),
      new THREE.MeshStandardMaterial({ color: parseInt(borderHex.replace('#', ''), 16), roughness: 0.4 })
    );
    strip.position.set(cx, 0.24, cz - d / 2 + 0.6);
    group.add(strip);

    if (title) {
      const floorText = makeFloorTextPlane(title, subtitle, Math.min(w - 1.5, 20), 4.6, borderHex);
      floorText.position.set(cx - (w - Math.min(w - 1.5, 20)) / 2 + 0.4, 0.26, cz - d / 2 + 3.2);
      group.add(floorText);
    }
  }

  // Directional 3D Chevron Arrow for Animated Escape Routes
  function createChevron3D() {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.85);
    shape.lineTo(0.85, -0.55);
    shape.lineTo(0.35, -0.55);
    shape.lineTo(0, 0.08);
    shape.lineTo(-0.35, -0.55);
    shape.lineTo(-0.85, -0.55);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4ADE80,
      emissive: 0x22C55E,
      emissiveIntensity: 0.85,
      roughness: 0.2
    });
    return new THREE.Mesh(geo, mat);
  }

  function buildSceneContent(config) {
    const { extinguishers, exits, criticals, assemblyPoint, selectedItem, layerFlags } = config;

    clickableMeshes = [];
    labelSprites = [];
    extGroupsById = {};
    pulsingRings = [];
    routeArrows = [];
    beaconBeam = null;

    layers = {
      extinguishers: new THREE.Group(),
      exits: new THREE.Group(),
      routes: new THREE.Group(),
      critical: new THREE.Group(),
      assembly: new THREE.Group()
    };

    // 1. Sleek Floating Architectural Pedestal / Plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(108, 2.2, 70),
      new THREE.MeshStandardMaterial({ color: 0x0F1F44, roughness: 0.65, metalness: 0.2 })
    );
    plinth.position.y = -1.2;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const topDeck = new THREE.Mesh(
      new THREE.BoxGeometry(107, 0.25, 69),
      new THREE.MeshStandardMaterial({ color: 0xCBD5E1, roughness: 0.8 })
    );
    topDeck.position.y = -0.08;
    topDeck.receiveShadow = true;
    scene.add(topDeck);

    // 2. Building & Sectors
    const building = new THREE.Group();
    scene.add(building);

    // External Asphalt Driveway + Green Safety Plaza Strip
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(98, 0.16, 13.8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
    );
    road.position.set(0, 0.12, 23.8);
    road.receiveShadow = true;
    building.add(road);

    // Crisp White Crosswalk stripes leading to Assembly Point
    for (let i = -3; i <= 3; i++) {
      const cw = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.04, 3.6),
        new THREE.MeshBasicMaterial({ color: 0xF8FAFC })
      );
      cw.position.set(-2 + i * 1.3, 0.22, 19.6);
      building.add(cw);
    }

    // Green landscaped trees flanking the safe assembly area
    [[-42, 25], [-34, 27], [32, 27], [42, 25]].forEach(([tx, tz]) => {
      const tr = createTree3D(0.95);
      tr.position.set(tx, 0.2, tz);
      building.add(tr);
    });

    // 5 Epoxy-Coated Interior Sectors with Floor Typography (ZERO cluttered floating sector boxes!)
    addSectorFloor(building, 77, 44, 235, 225, 0xEFF6FF, '#2563EB', 'ALMOXARIFADO', 'RISCO MÉDIO · CLASSE A/B');
    addSectorFloor(building, 77, 269, 235, 189, 0xF0FDFA, '#0D9488', 'ADM & TI / CCO', 'RISCO BAIXO · SERVIDORES i9');
    addSectorFloor(building, 312, 44, 275, 238, 0xFFF7ED, '#EA580C', 'OFICINA MECÂNICA', 'RISCO ALTO · BOXES & VALA');
    addSectorFloor(building, 312, 282, 275, 176, 0xFEFCE8, '#CA8A04', 'ELÉTRICA / NR-10', 'RISCO ALTO · SUBESTAÇÃO');
    addSectorFloor(building, 587, 44, 356, 414, 0xFEF2F2, '#DC2626', 'ABASTECIMENTO DIESEL', 'RISCO ALTO · INFLAMÁVEIS');

    // Architectural Glass-Concrete Walls
    addWallSegment(building, 75, 42, 945, 42, 5.6, 0.45, 0x1E293B, 0.34);
    addWallSegment(building, 75, 460, 945, 460, 2.8, 0.4, 0x1E293B, 0.20); // Lower front wall for clear sightline
    addWallSegment(building, 75, 42, 75, 460, 4.8, 0.45, 0x1E293B, 0.28);
    addWallSegment(building, 945, 42, 945, 460, 4.8, 0.45, 0x1E293B, 0.28);

    // Interior dividers
    addWallSegment(building, 312, 44, 312, 458, 3.8, 0.32, 0x334155, 0.22);
    addWallSegment(building, 587, 44, 587, 458, 4.2, 0.36, 0x991B1B, 0.26);
    addWallSegment(building, 77, 269, 312, 269, 3.4, 0.30, 0x0F766E, 0.22);
    addWallSegment(building, 312, 282, 587, 282, 3.4, 0.30, 0xB45309, 0.22);

    // 3. Detailed 3D Garage Props
    // 2 Real Urbano Itaquá (Marcopolo Torino) Buses in Maintenance Bays (front facing camera!)
    const bus1 = createBus3D();
    bus1.rotation.y = -Math.PI / 2;
    const b1p = svgToWorld(365, 170);
    bus1.position.set(b1p.x, 0.22, b1p.z);
    building.add(bus1);

    const bus2 = createBus3D();
    bus2.rotation.y = -Math.PI / 2;
    const b2p = svgToWorld(535, 170);
    bus2.position.set(b2p.x, 0.22, b2p.z);
    building.add(bus2);

    // Maintenance Pit (Vala Óleo) with yellow safety curb
    const pitPos = svgToWorld(450, 172);
    const pitBorder = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.14, 11.2),
      new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.5 })
    );
    pitBorder.position.set(pitPos.x, 0.22, pitPos.z);
    building.add(pitBorder);
    const pitInner = new THREE.Mesh(
      new THREE.BoxGeometry(3.9, 0.18, 10.3),
      new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.9 })
    );
    pitInner.position.set(pitPos.x, 0.24, pitPos.z);
    building.add(pitInner);

    // Fueling Island (Ilha Diesel) + Modern Canopy + Bollards
    const ilhaPos = svgToWorld(725, 148);
    const ilhaBase = new THREE.Mesh(
      new THREE.BoxGeometry(13.6, 0.5, 4.2),
      new THREE.MeshStandardMaterial({ color: 0xB91C1C, roughness: 0.4 })
    );
    ilhaBase.position.set(ilhaPos.x, 0.45, ilhaPos.z);
    ilhaBase.castShadow = true;
    building.add(ilhaBase);

    [-3.8, 0, 3.8].forEach(ox => {
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 2.25, 1.05),
        new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.25, metalness: 0.1 })
      );
      pump.position.set(ilhaPos.x + ox, 1.8, ilhaPos.z);
      pump.castShadow = true;
      building.add(pump);

      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.55, 1.08),
        new THREE.MeshBasicMaterial({ color: 0x0EA5E9 })
      );
      screen.position.set(ilhaPos.x + ox, 2.25, ilhaPos.z);
      building.add(screen);
    });

    // Yellow safety bollards
    [-6.6, 6.6].forEach(ox => {
      [-1.5, 1.5].forEach(oz => {
        const bol = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.22, 1.35, 10),
          new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.4 })
        );
        bol.position.set(ilhaPos.x + ox, 0.88, ilhaPos.z + oz);
        building.add(bol);
      });
    });

    // Canopy roof with white LED glow underneath
    [-5.2, 5.2].forEach(ox => {
      const pil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.36, 5.0, 12),
        new THREE.MeshStandardMaterial({ color: 0x7F1D1D, metalness: 0.4, roughness: 0.4 })
      );
      pil.position.set(ilhaPos.x + ox, 2.8, ilhaPos.z);
      building.add(pil);
    });
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 0.48, 6.0),
      new THREE.MeshStandardMaterial({ color: 0xDC2626, transparent: true, opacity: 0.72, roughness: 0.3 })
    );
    canopy.position.set(ilhaPos.x, 5.45, ilhaPos.z);
    canopy.castShadow = true;
    building.add(canopy);

    // Cylindrical Horizontal Diesel Tank inside Concrete Containment Dike
    const tankPos = svgToWorld(877, 166);
    const dike = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.75, 10.2),
      new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.8 })
    );
    dike.position.set(tankPos.x, 0.55, tankPos.z);
    building.add(dike);

    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 2.5, 7.6, 26),
      new THREE.MeshStandardMaterial({ color: 0xDC2626, roughness: 0.28, metalness: 0.42 })
    );
    tank.rotation.x = Math.PI / 2;
    tank.position.set(tankPos.x, 3.3, tankPos.z);
    tank.castShadow = true;
    building.add(tank);

    // 2 Real Urbano Itaquá Buses on Fueling Lanes (Pista 01 & Pista 02)
    const bus3 = createBus3D();
    const b3p = svgToWorld(688, 282);
    bus3.position.set(b3p.x, 0.22, b3p.z);
    building.add(bus3);

    const bus4 = createBus3D();
    const b4p = svgToWorld(688, 344);
    bus4.position.set(b4p.x, 0.22, b4p.z);
    building.add(bus4);

    // Electrical Substation with Warning Yellow Stripes
    const subPos = svgToWorld(524, 384);
    const subBox = new THREE.Mesh(
      new THREE.BoxGeometry(8.0, 3.4, 5.4),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.35 })
    );
    subBox.position.set(subPos.x, 1.9, subPos.z);
    subBox.castShadow = true;
    building.add(subBox);
    const subStripe = new THREE.Mesh(
      new THREE.BoxGeometry(8.08, 0.5, 5.48),
      new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.4 })
    );
    subStripe.position.set(subPos.x, 3.1, subPos.z);
    building.add(subStripe);

    // TI Server Racks with Glowing Green LEDs
    const tiPos = svgToWorld(135, 366);
    [-2.0, 0, 2.0].forEach(ox => {
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 3.4, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.3, metalness: 0.5 })
      );
      rack.position.set(tiPos.x + ox, 1.9, tiPos.z);
      rack.castShadow = true;
      building.add(rack);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 2.2, 2.26),
        new THREE.MeshBasicMaterial({ color: 0x10B981 })
      );
      led.position.set(tiPos.x + ox + 0.45, 2.0, tiPos.z);
      building.add(led);
    });

    // Warehouse Shelving + Stacked Tires
    [134, 168].forEach(sy => {
      const sp = svgToWorld(138, sy);
      const shelf = new THREE.Mesh(
        new THREE.BoxGeometry(7.8, 3.0, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x2563EB, roughness: 0.45 })
      );
      shelf.position.set(sp.x, 1.7, sp.z);
      shelf.castShadow = true;
      building.add(shelf);
    });
    const tirePos = svgToWorld(252, 146);
    for (let k = 0; k < 4; k++) {
      const tire = new THREE.Mesh(
        new THREE.TorusGeometry(1.35, 0.46, 12, 20),
        new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.85 })
      );
      tire.rotation.x = Math.PI / 2;
      tire.position.set(tirePos.x, 0.65 + k * 0.88, tirePos.z);
      tire.castShadow = true;
      building.add(tire);
    }

    // 4. LAYER: 12 DETAILED 3D EXTINGUISHERS WITH NR-23 FLOOR DEMARCATION
    extinguishers.forEach(ext => {
      const pos = pctToWorld(ext.x, ext.y);
      const ag = AGENT_TYPES[ext.agent];
      const colorInt = parseInt(ag.badgeBg.replace('#', ''), 16);
      const isCarreta = ext.capacity.includes('50L');
      const isSelected = selectedItem && selectedItem.kind === 'ext' && selectedItem.id === ext.id;

      const extGroup = new THREE.Group();
      extGroup.position.set(pos.x, 0.24, pos.z);

      // NR-23 Red/Yellow Painted Floor Safety Square under every extinguisher!
      const nrOuter = new THREE.Mesh(
        new THREE.BoxGeometry(isCarreta ? 3.8 : 2.5, 0.04, isCarreta ? 3.8 : 2.5),
        new THREE.MeshBasicMaterial({ color: 0xFACC15 })
      );
      extGroup.add(nrOuter);
      const nrInner = new THREE.Mesh(
        new THREE.BoxGeometry(isCarreta ? 3.1 : 1.9, 0.06, isCarreta ? 3.1 : 1.9),
        new THREE.MeshBasicMaterial({ color: 0xDC2626 })
      );
      extGroup.add(nrInner);

      // Glossy Cylinder Body
      const cylR = isCarreta ? 1.05 : 0.66;
      const cylH = isCarreta ? 3.5 : 2.5;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(cylR, cylR, cylH, 20),
        new THREE.MeshStandardMaterial({ color: colorInt, roughness: 0.22, metalness: 0.35 })
      );
      body.position.y = cylH / 2 + 0.06;
      body.castShadow = true;
      body.userData = { kind: 'ext', id: ext.id, title: `${ext.code} · ${ag.label} (${ext.capacity})`, alert: ext.health.label };
      extGroup.add(body);
      clickableMeshes.push(body);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(cylR, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: colorInt, roughness: 0.22, metalness: 0.35 })
      );
      dome.position.y = cylH + 0.06;
      extGroup.add(dome);

      // Metallic Valve + Side Hose Nozzle
      const valve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.25, 0.6, 12),
        new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.85, roughness: 0.2 })
      );
      valve.position.y = cylH + cylR * 0.85 + 0.25;
      extGroup.add(valve);

      const hose = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, cylH * 0.72, 8),
        new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.7 })
      );
      hose.position.set(cylR + 0.18, cylH * 0.58, 0);
      hose.rotation.z = -0.15;
      extGroup.add(hose);

      // Generous invisible click/hover hitbox
      const hitBox = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.y = 2.0;
      hitBox.userData = { kind: 'ext', id: ext.id, title: `${ext.code} · ${ag.label} (${ext.capacity})`, alert: ext.health.label };
      extGroup.add(hitBox);
      clickableMeshes.push(hitBox);

      // Pulsing Floor Ring for Critical / <=30d OR Selected
      if (ext.health.isRed || isSelected) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.65, 2.55, 30),
          new THREE.MeshBasicMaterial({
            color: ext.health.isRed ? 0xEF4444 : 0x38BDF8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.12;
        extGroup.add(ring);
        pulsingRings.push({ mesh: ring, phase: Math.random() * Math.PI * 2 });
      }

      // Vertical Light Beacon Beam on the Selected Extinguisher!
      if (isSelected) {
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 1.5, 11.5, 20, 1, true),
          new THREE.MeshBasicMaterial({
            color: ext.health.isRed ? 0xEF4444 : 0x38BDF8,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        beam.position.y = 5.8;
        extGroup.add(beam);
        beaconBeam = beam;
      }

      // Clean Compact Label Pill (only code + agent, auto-width, toggleable!)
      const shortLbl = `${ext.code.replace('EXT-', 'E')} ${ag.code}${ext.health.isRed ? ' !' : ''}`;
      const sp = makeCompactPill(
        shortLbl,
        isSelected ? '#0F1F44' : ag.badgeBg,
        '#FFFFFF',
        isSelected ? 2.4 : 1.85,
        ext.health.isRed ? '#FDE047' : (isSelected ? '#38BDF8' : '#FFFFFF')
      );
      sp.position.y = cylH + (isSelected ? 3.2 : 2.35);
      sp.visible = showLabels || isSelected || ext.health.isRed;
      extGroup.add(sp);
      labelSprites.push({ sprite: sp, forceShow: isSelected || ext.health.isRed });

      extGroupsById[ext.id] = { group: extGroup, worldPos: pos };
      layers.extinguishers.add(extGroup);
    });

    // 5. LAYER: 4 ILLUMINATED 3D EMERGENCY EXITS (S1-S4)
    exits.forEach(ex => {
      const pos = pctToWorld(ex.x, ex.y);
      const exG = new THREE.Group();
      exG.position.set(pos.x, 0.24, pos.z);

      // Glowing green doorframe arch
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x16A34A,
        emissive: 0x22C55E,
        emissiveIntensity: 0.65,
        roughness: 0.25
      });
      const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.0, 0.65), frameMat);
      leftPost.position.set(-1.35, 2.0, 0);
      exG.add(leftPost);
      const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.0, 0.65), frameMat);
      rightPost.position.set(1.35, 2.0, 0);
      exG.add(rightPost);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.65, 0.72), frameMat);
      topBar.position.set(0, 4.1, 0);
      topBar.userData = { kind: 'exit', id: ex.id, title: `${ex.code} · ${ex.name}` };
      exG.add(topBar);
      clickableMeshes.push(topBar);

      const hit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 1.4), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 2.1;
      hit.userData = { kind: 'exit', id: ex.id, title: `${ex.code} · ${ex.name}` };
      exG.add(hit);
      clickableMeshes.push(hit);

      const sp = makeCompactPill(`${ex.code} SAÍDA`, '#16A34A', '#FFFFFF', 1.9, '#FFFFFF');
      sp.position.y = 5.4;
      sp.visible = showLabels;
      exG.add(sp);
      labelSprites.push({ sprite: sp, forceShow: false });

      layers.exits.add(exG);
    });

    // 6. LAYER: HYDRANTS & EMERGENCY CUTOFFS
    criticals.forEach(cr => {
      const pos = pctToWorld(cr.x, cr.y);
      const isHyd = cr.type === 'HIDRANTE';
      const g = new THREE.Group();
      g.position.set(pos.x, 0.24, pos.z);

      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 2.5, 1.0),
        new THREE.MeshStandardMaterial({
          color: isHyd ? 0x0284C7 : 0xD97706,
          emissive: isHyd ? 0x0369A1 : 0xB45309,
          emissiveIntensity: 0.25,
          roughness: 0.3
        })
      );
      cab.position.y = 1.25;
      cab.castShadow = true;
      cab.userData = { kind: 'critical', id: cr.id, title: `${cr.code} · ${cr.name}` };
      g.add(cab);
      clickableMeshes.push(cab);

      const sp = makeCompactPill(cr.code, isHyd ? '#0284C7' : '#D97706', '#FFFFFF', 1.75, '#FFFFFF');
      sp.position.y = 3.7;
      sp.visible = showLabels;
      g.add(sp);
      labelSprites.push({ sprite: sp, forceShow: false });

      layers.critical.add(g);
    });

    // 7. LAYER: SAFE ASSEMBLY POINT (PONTO DE ENCONTRO)
    const pePos = pctToWorld(assemblyPoint.x, assemblyPoint.y);
    const peG = new THREE.Group();
    peG.position.set(pePos.x, 0.24, pePos.z);

    const pePad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.9, 0.26, 32),
      new THREE.MeshStandardMaterial({ color: 0x16A34A, emissive: 0x15803D, emissiveIntensity: 0.4 })
    );
    pePad.userData = { kind: 'pe', id: 'pe-01', title: 'Ponto de Encontro Seguro (PE)' };
    peG.add(pePad);
    clickableMeshes.push(pePad);

    const peRing = new THREE.Mesh(
      new THREE.RingGeometry(4.95, 5.45, 32),
      new THREE.MeshBasicMaterial({ color: 0x86EFAC, side: THREE.DoubleSide })
    );
    peRing.rotation.x = -Math.PI / 2;
    peRing.position.y = 0.14;
    peG.add(peRing);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 5.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xF8FAFC, metalness: 0.5, roughness: 0.3 })
    );
    pole.position.y = 2.6;
    peG.add(pole);

    const peLbl = makeCompactPill('🏁 PONTO DE ENCONTRO', '#15803D', '#FFFFFF', 2.45, '#FFFFFF');
    peLbl.position.y = 6.2;
    peG.add(peLbl);
    layers.assembly.add(peG);

    // 8. LAYER: ANIMATED GLOWING GREEN 3D ESCAPE ROUTES + DIRECTIONAL CHEVRONS
    const routePaths = [
      [[190, 190], [190, 435], [88, 455], [88, 560], [432, 560]],
      [[440, 195], [440, 536]],
      [[760, 220], [760, 415], [932, 415], [932, 560], [526, 560]]
    ];
    routePaths.forEach(pts => {
      const vecs = pts.map(([sx, sy]) => {
        const w = svgToWorld(sx, sy);
        return new THREE.Vector3(w.x, 0.34, w.z);
      });
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.06);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 64, 0.32, 8, false),
        new THREE.MeshStandardMaterial({
          color: 0x16A34A,
          emissive: 0x22C55E,
          emissiveIntensity: 0.65,
          roughness: 0.25
        })
      );
      layers.routes.add(tube);

      for (let i = 0; i < 4; i++) {
        const chev = createChevron3D();
        layers.routes.add(chev);
        routeArrows.push({ mesh: chev, curve, offset: i / 4 });
      }
    });

    Object.keys(layers).forEach(k => {
      layers[k].visible = Boolean(layerFlags[k]);
      scene.add(layers[k]);
    });
  }

  function applyThemeLighting() {
    if (!scene || !lights.hemi || !lights.dir) return;
    if (emergencyNightMode) {
      scene.background = new THREE.Color(0x071024);
      scene.fog = new THREE.Fog(0x071024, 120, 230);
      lights.hemi.intensity = 0.26;
      lights.dir.intensity = 0.24;
      lights.rim.intensity = 0.55;
    } else {
      scene.background = new THREE.Color(0xEEF2F6);
      scene.fog = new THREE.Fog(0xEEF2F6, 130, 240);
      lights.hemi.intensity = 0.92;
      lights.dir.intensity = 0.85;
      lights.rim.intensity = 0.25;
    }
  }

  function updateCameraPosition() {
    if (!camera) return;
    // Smooth damping toward goal
    const ease = 0.14;
    cur.theta += (goal.theta - cur.theta) * ease;
    cur.phi += (goal.phi - cur.phi) * ease;
    cur.radius += (goal.radius - cur.radius) * ease;
    cur.tx += (goal.tx - cur.tx) * ease;
    cur.tz += (goal.tz - cur.tz) * ease;

    const x = cur.tx + cur.radius * Math.sin(cur.phi) * Math.sin(cur.theta);
    const y = cur.radius * Math.cos(cur.phi);
    const z = cur.tz + cur.radius * Math.sin(cur.phi) * Math.cos(cur.theta);
    camera.position.set(x, Math.max(7, y), z);
    camera.lookAt(cur.tx, 1.8, cur.tz);
  }

  function bindControls(dom) {
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const updateHover = (clientX, clientY) => {
      if (!renderer || !camera) return;
      const rect = dom.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);

      if (hits.length > 0 && hits[0].object.userData && hits[0].object.userData.title) {
        const ud = hits[0].object.userData;
        hoveredId = ud.id;
        dom.style.cursor = 'pointer';
        if (hoverTooltipEl) {
          hoverTooltipEl.textContent = ud.alert ? `${ud.title} · ${ud.alert}` : ud.title;
          hoverTooltipEl.style.left = `${Math.min(rect.width - 180, Math.max(12, clientX - rect.left + 12))}px`;
          hoverTooltipEl.style.top = `${Math.max(12, clientY - rect.top - 36)}px`;
          hoverTooltipEl.classList.remove('hidden');
        }
      } else {
        hoveredId = null;
        dom.style.cursor = isDragging ? 'grabbing' : 'grab';
        if (hoverTooltipEl) hoverTooltipEl.classList.add('hidden');
      }
    };

    const onDown = (e) => {
      isDragging = true;
      dragMoved = false;
      const pt = e.touches ? e.touches[0] : e;
      lastX = pt.clientX;
      lastY = pt.clientY;
      dom.style.cursor = 'grabbing';
    };

    const onMove = (e) => {
      const pt = e.touches ? e.touches[0] : e;
      if (!isDragging) {
        if (!e.touches) updateHover(pt.clientX, pt.clientY);
        return;
      }
      const dx = pt.clientX - lastX;
      const dy = pt.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
      lastX = pt.clientX;
      lastY = pt.clientY;

      goal.theta -= dx * 0.008;
      goal.phi = Math.max(0.22, Math.min(1.26, goal.phi - dy * 0.007));
    };

    const onUp = (e) => {
      if (!isDragging) return;
      isDragging = false;
      dom.style.cursor = 'grab';
      if (!dragMoved && renderer && camera && onSelectCallback) {
        const pt = e.changedTouches ? e.changedTouches[0] : e;
        const rect = dom.getBoundingClientRect();
        mouse.x = ((pt.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((pt.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(clickableMeshes, false);
        if (hits.length > 0 && hits[0].object.userData && hits[0].object.userData.kind) {
          onSelectCallback(hits[0].object.userData.kind, hits[0].object.userData.id);
        }
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      goal.radius = Math.max(36, Math.min(138, goal.radius + (e.deltaY > 0 ? 7 : -7)));
    };

    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    dom.addEventListener('touchstart', onDown, { passive: true });
    dom.addEventListener('touchmove', onMove, { passive: true });
    dom.addEventListener('touchend', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    dom._cleanup3d = () => {
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      dom.removeEventListener('touchstart', onDown);
      dom.removeEventListener('touchmove', onMove);
      dom.removeEventListener('touchend', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }

  function unmount() {
    if (animId) { cancelAnimationFrame(animId); animId = null; }
    if (renderer && renderer.domElement && renderer.domElement._cleanup3d) {
      renderer.domElement._cleanup3d();
    }
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    scene = null;
    camera = null;
    mountEl = null;
    hoverTooltipEl = null;
  }

  function mount(containerId, config) {
    unmount();
    const container = document.getElementById(containerId);
    if (!container) return false;
    if (typeof THREE === 'undefined') {
      container.innerHTML = `<div class="p-8 text-center text-xs text-slate-500">Motor 3D (Three.js) requer internet na primeira carga. Volte para o modo <strong>Planta 2D</strong>.</div>`;
      return false;
    }

    mountEl = container;
    onSelectCallback = config.onSelect || null;
    const w = Math.max(300, container.clientWidth);
    const h = Math.max(380, container.clientHeight || 500);

    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 420);
    updateCameraPosition();

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    container.innerHTML = '';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    // Floating Hover Tooltip
    hoverTooltipEl = document.createElement('div');
    hoverTooltipEl.className = 'hidden pointer-events-none absolute z-30 px-2.5 py-1 rounded-lg bg-navy-950/90 text-white text-[11px] font-semibold shadow-xl border border-white/15 whitespace-nowrap';
    container.appendChild(hoverTooltipEl);

    // 3-Point Studio Lighting Rig
    lights.hemi = new THREE.HemisphereLight(0xFFFFFF, 0xCBD5E1, 0.92);
    scene.add(lights.hemi);

    lights.dir = new THREE.DirectionalLight(0xFFFBF2, 0.85);
    lights.dir.position.set(44, 78, 48);
    lights.dir.castShadow = true;
    lights.dir.shadow.mapSize.width = 2048;
    lights.dir.shadow.mapSize.height = 2048;
    lights.dir.shadow.camera.left = -64;
    lights.dir.shadow.camera.right = 64;
    lights.dir.shadow.camera.top = 52;
    lights.dir.shadow.camera.bottom = -52;
    lights.dir.shadow.bias = -0.0005;
    scene.add(lights.dir);

    lights.rim = new THREE.DirectionalLight(0x38BDF8, 0.25);
    lights.rim.position.set(-50, 35, -45);
    scene.add(lights.rim);

    applyThemeLighting();
    buildSceneContent(config);
    bindControls(renderer.domElement);

    const startClock = performance.now();
    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const t = (now - startClock) * 0.001;

      if (autoRotate && !isDragging) {
        goal.theta += 0.0042;
      }

      updateCameraPosition();

      // Pulse critical rings smoothly
      pulsingRings.forEach(item => {
        const s = 1 + 0.28 * Math.sin(t * 4.2 + item.phase);
        item.mesh.scale.set(s, s, 1);
        item.mesh.material.opacity = 0.5 + 0.45 * Math.sin(t * 4.2 + item.phase);
      });

      // Gentle hover elevation on hovered extinguisher
      Object.keys(extGroupsById).forEach(id => {
        const targetY = hoveredId === id ? 0.75 : 0.24;
        extGroupsById[id].group.position.y += (targetY - extGroupsById[id].group.position.y) * 0.2;
      });

      // Animate 3D directional chevrons flowing along escape routes
      routeArrows.forEach(item => {
        const u = (t * 0.20 + item.offset) % 1;
        const p = item.curve.getPointAt(u);
        const tan = item.curve.getTangentAt(u);
        item.mesh.position.set(p.x, 0.58, p.z);
        item.mesh.rotation.y = Math.atan2(tan.x, tan.z);
      });

      if (beaconBeam) {
        beaconBeam.rotation.y = t * 0.8;
      }

      if (mountEl && renderer && camera) {
        const cw = mountEl.clientWidth;
        const ch = mountEl.clientHeight;
        if (cw > 0 && ch > 0 && Math.abs(cw - renderer.domElement.width / renderer.getPixelRatio()) > 4) {
          camera.aspect = cw / ch;
          camera.updateProjectionMatrix();
          renderer.setSize(cw, ch);
        }
      }

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);
    return true;
  }

  function setPreset(preset) {
    autoRotate = false;
    if (preset === 'iso') {
      goal = { theta: -0.44, phi: 0.88, radius: 88, tx: 0, tz: 2 };
    } else if (preset === 'top') {
      goal = { theta: 0, phi: 0.22, radius: 94, tx: 0, tz: 1 };
    } else if (preset === 'garage') {
      goal = { theta: 0.58, phi: 1.06, radius: 66, tx: 14, tz: -2 };
    }
  }

  function focusExtinguisher(extId) {
    const entry = extGroupsById[extId];
    if (!entry) return;
    autoRotate = false;
    goal.tx = entry.worldPos.x;
    goal.tz = entry.worldPos.z;
    goal.radius = 48;
    goal.phi = 0.86;
  }

  function zoom(delta) {
    goal.radius = Math.max(36, Math.min(138, goal.radius + delta));
  }

  function toggleAutoRotate() {
    autoRotate = !autoRotate;
    return autoRotate;
  }

  function toggleEmergencyNight() {
    emergencyNightMode = !emergencyNightMode;
    applyThemeLighting();
    return emergencyNightMode;
  }

  function toggleLabels() {
    showLabels = !showLabels;
    labelSprites.forEach(item => {
      item.sprite.visible = showLabels || item.forceShow;
    });
    return showLabels;
  }

  function getFlags() {
    return { autoRotate, emergencyNightMode, showLabels };
  }

  return {
    mount,
    unmount,
    setPreset,
    focusExtinguisher,
    zoom,
    toggleAutoRotate,
    toggleEmergencyNight,
    toggleLabels,
    getFlags
  };
})();
