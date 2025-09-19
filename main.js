const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Position camera and ensure it looks at the origin
camera.position.set(10, 5, 10);
camera.lookAt(0, 0, 0);

// Add lighting
const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
directionalLight.position.set(5, 5, 5);
scene.add(directionalLight);
const ambientLight = new THREE.AmbientLight(0xffffff, 1);
scene.add(ambientLight);
const pointLight = new THREE.PointLight(0xffffff, 3, 100);
pointLight.position.set(-5, 3, -5);
scene.add(pointLight);

// Add OrbitControls
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.minDistance = 3;
controls.maxDistance = 30;
controls.update();

// Add a simple gradient background
const gradientTexture = new THREE.CanvasTexture(generateGradientCanvas());
scene.background = gradientTexture;

function generateGradientCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, '#235789');
    gradient.addColorStop(1, '#0A1128');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
    return canvas;
}

// Create a jet aircraft model
const jetModel = new THREE.Group();
scene.add(jetModel);

// Overall jet dimensions
const jetLength = 6;
const jetWidth = 1.5;
const jetHeight = 0.8;

// Create fuselage (main body)
const fuselageGeometry = new THREE.CylinderGeometry(0.5, 0.3, jetLength, 16);
fuselageGeometry.rotateZ(Math.PI / 2);
const fuseMaterial = new THREE.MeshPhongMaterial({ 
    color: 0x888888,
    transparent: true,
    opacity: 0.9,
    shininess: 100 
});
const fuselage = new THREE.Mesh(fuselageGeometry, fuseMaterial);
fuselage.position.set(0, 0, 0);
jetModel.add(fuselage);

// Create nose cone (more aerodynamic)
const noseGeometry = new THREE.ConeGeometry(0.5, 1.5, 16);
noseGeometry.rotateZ(-Math.PI / 2);
const noseMaterial = new THREE.MeshPhongMaterial({ color: 0x777777, shininess: 80 });
const nose = new THREE.Mesh(noseGeometry, noseMaterial);
nose.position.set(-jetLength/2 - 0.3, 0, 0);
jetModel.add(nose);

// Create main wings
const wingGeometry = new THREE.BoxGeometry(2, 0.1, 4);
const wingMaterial = new THREE.MeshPhongMaterial({ color: 0x555555, shininess: 70 });
const wings = new THREE.Mesh(wingGeometry, wingMaterial);
wings.position.set(-0.5, -0.2, 0);
jetModel.add(wings);

// Create tail wings
const tailWingGeometry = new THREE.BoxGeometry(1, 0.1, 1.5);
const tailWings = new THREE.Mesh(tailWingGeometry, wingMaterial);
tailWings.position.set(jetLength/2 - 1, -0.1, 0);
jetModel.add(tailWings);

// Create vertical stabilizer (tail fin)
const tailFinGeometry = new THREE.BoxGeometry(1.2, 1, 0.1);
const tailFin = new THREE.Mesh(tailFinGeometry, wingMaterial);
tailFin.position.set(jetLength/2 - 1, 0.5, 0);
jetModel.add(tailFin);

// Create jet engines (two, one under each wing)
const engineGeometry = new THREE.CylinderGeometry(0.25, 0.3, 1.2, 16);
engineGeometry.rotateZ(Math.PI / 2);
const engineMaterial = new THREE.MeshPhongMaterial({ color: 0x333333, shininess: 90 });

// Left engine
const leftEngine = new THREE.Mesh(engineGeometry, engineMaterial);
leftEngine.position.set(-0.5, -0.6, -1.2);
jetModel.add(leftEngine);

// Right engine
const rightEngine = new THREE.Mesh(engineGeometry, engineMaterial);
rightEngine.position.set(-0.5, -0.6, 1.2);
jetModel.add(rightEngine);

// Add wireframe to the jet for better visualization
function addWireframeToObject(object) {
    object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            const wireframeGeometry = new THREE.WireframeGeometry(child.geometry);
            const wireframeMaterial = new THREE.LineBasicMaterial({ 
                color: 0xffffff, 
                transparent: true, 
                opacity: 0.2 
            });
            const wireframe = new THREE.LineSegments(wireframeGeometry, wireframeMaterial);
            child.add(wireframe);
        }
    });
}

addWireframeToObject(jetModel);

// Add a grid for reference
const gridHelper = new THREE.GridHelper(30, 30, 0x444444, 0x222222);
scene.add(gridHelper);

// Create a bounding sphere for collision detection
const jetBoundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 3);

// Add flow field visualization
const flowFieldGroup = new THREE.Group();
scene.add(flowFieldGroup);

// Streamline system for CFD simulation
const streamlinesGroup = new THREE.Group();
scene.add(streamlinesGroup);

const streamlines = [];
const numStreamlines = 120; // Increased for better visualization
const steps = 120; // Increased for longer streamlines
const dt = 0.08; // Time step for integration

let time = 0;
let frameCount = 0;

// Basic flow field parameters
const flowParams = {
    baseSpeed: 0.5,          // Base flow speed
    flowDirection: new THREE.Vector3(1, 0, 0), // Flow direction (x-axis)
    objectInfluence: 4.0,    // How far the object affects the flow
    flowVariation: 0.1,      // Random variation in the flow
    timeScale: 0.2,          // How fast the flow changes over time
    pressureScale: 0.8,      // Scale factor for pressure calculation
    colorMin: 0.1,           // Minimum value for color mapping
    colorMax: 0.9,           // Maximum value for color mapping
    streamlineLength: 100,   // Length of streamlines
    surfaceFlow: 1.0,        // How much flow follows the surface
    surfaceOffset: 0.05,     // Small offset to prevent z-fighting and ensure streamlines touch surface
    jetAngle: 0,             // Angle of attack in radians
};

// Set initial jet angle
jetModel.rotation.z = flowParams.jetAngle;

// Function to check if a point is inside or very close to the jet model
function isInsideJet(position) {
    // Transform point to jet's local coordinate system
    const localPos = position.clone().sub(jetModel.position);
    
    // Distance from the fuselage centerline
    const distanceFromCenterline = Math.sqrt(localPos.y * localPos.y + localPos.z * localPos.z);
    
    // Check if inside fuselage (approximated as cylinder)
    if (Math.abs(localPos.x) < jetLength/2 && distanceFromCenterline < 0.6) {
        return true;
    }
    
    // Check if inside nose cone (approximated)
    if (localPos.x < -jetLength/2 && localPos.x > -jetLength/2 - 1.5 && 
        distanceFromCenterline < 0.5 * (1 - (localPos.x + jetLength/2) / -1.5)) {
        return true;
    }
    
    // Check if inside wings (approximated)
    if (Math.abs(localPos.x + 0.5) < 1 && Math.abs(localPos.z) < 2 && 
        localPos.y > -0.3 && localPos.y < -0.1) {
        return true;
    }
    
    // Check if inside engines (approximated)
    const leftEnginePos = new THREE.Vector3(-0.5, -0.6, -1.2);
    const rightEnginePos = new THREE.Vector3(-0.5, -0.6, 1.2);
    
    if (position.distanceTo(leftEnginePos) < 0.3 || position.distanceTo(rightEnginePos) < 0.3) {
        return true;
    }
    
    // Simple bounding sphere check as a fallback
    return position.distanceTo(jetModel.position) < 0.8;
}

// Get nearest point on jet surface (approximated for efficiency)
function getNearestPointOnJet(position) {
    // For simplicity, project from the center of the jet towards the point
    const direction = position.clone().sub(jetModel.position).normalize();
    
    // Start from the center and move outward until we hit the surface or reach a max distance
    let testPoint = jetModel.position.clone();
    const step = 0.1;
    const maxSteps = 30;
    
    for (let i = 0; i < maxSteps; i++) {
        testPoint.add(direction.clone().multiplyScalar(step));
        
        // If the test point is outside the jet, we've found our surface point
        if (!isInsideJet(testPoint)) {
            // Go back half a step for more accuracy
            testPoint.sub(direction.clone().multiplyScalar(step * 0.5));
            return testPoint;
        }
    }
    
    // If we couldn't find a proper surface point, approximate
    return jetModel.position.clone().add(direction.multiplyScalar(1.0));
}

// Define a physically-based velocity field with proper jet interaction
function getVelocityAtPoint(x, y, z, time) {
    const pos = new THREE.Vector3(x, y, z);
    
    // Base uniform flow in x direction
    const baseFlow = flowParams.flowDirection.clone().normalize().multiplyScalar(flowParams.baseSpeed);
    
    // Add some small time-dependent variation for visual interest
    baseFlow.y += Math.sin(time * flowParams.timeScale + x * 0.3 + z * 0.3) * flowParams.flowVariation;
    baseFlow.z += Math.cos(time * flowParams.timeScale + x * 0.3) * flowParams.flowVariation;
    
    // Result velocity starts with the base flow
    let velocity = baseFlow.clone();
    
    // Check if inside the jet - if so, velocity is zero
    if (isInsideJet(pos)) {
        return new THREE.Vector3(0, 0, 0);
    }
    
    // Distance to the bounding sphere
    const distanceToJet = pos.distanceTo(jetModel.position);
    
    // If we're within the influence zone, modify the flow
    if (distanceToJet < flowParams.objectInfluence) {
        // Calculate how much the jet affects the flow
        const influence = 1 - (distanceToJet - jetBoundingSphere.radius) / 
                            (flowParams.objectInfluence - jetBoundingSphere.radius);
        const clampedInfluence = Math.max(0, Math.min(1, influence));
        
        // If very close to the jet, handle boundary layer effects
        if (distanceToJet < jetBoundingSphere.radius + flowParams.surfaceOffset) {
            // Find the nearest point on the jet surface and its normal
            const nearestPoint = getNearestPointOnJet(pos);
            const normal = pos.clone().sub(nearestPoint).normalize();
            
            // Get the flow component parallel to the surface
            const tangentialComponent = baseFlow.clone()
                .sub(normal.clone().multiplyScalar(baseFlow.dot(normal)));
            
            // Scale the tangential flow based on position
            // Front of jet has slower flow, sides have faster flow
            const dotProduct = normal.dot(flowParams.flowDirection.clone().normalize());
            
            // At the front and back (stagnation points), flow is very slow
            // At the sides, flow is fast (accelerated)
            const speedFactor = 1.0 - Math.pow(Math.abs(dotProduct), 2) * 0.7;
            
            // Scale tangential flow and add a small component to follow the surface
            velocity = tangentialComponent.clone().multiplyScalar(speedFactor * 1.8);
            
            // Add a small component to help streamlines follow the surface contour
            const perpComponent = new THREE.Vector3().crossVectors(normal, baseFlow).normalize();
            perpComponent.multiplyScalar(0.2 * flowParams.baseSpeed * (1 - Math.abs(dotProduct)));
            velocity.add(perpComponent);
            
            return velocity;
        } else {
            // Around the jet - flow diverts around the surface
            // Compute normal vector from jet center to point
            const normal = pos.clone().sub(jetModel.position).normalize();
            
            // Project the base flow onto the tangent plane
            const normalComponent = normal.clone().multiplyScalar(baseFlow.dot(normal));
            const tangentialComponent = baseFlow.clone().sub(normalComponent);
            
            // Scale up the tangential component to conserve "mass" (continuity equation)
            const scaleFactor = 1 / (1 - clampedInfluence * 0.8);
            tangentialComponent.multiplyScalar(scaleFactor);
            
            // Calculate dot product to determine position relative to flow
            const dotProduct = normal.dot(flowParams.flowDirection.clone().normalize());
            
            // Add wake behavior behind the jet
            if (dotProduct > 0.7) { // Behind the jet
                // In the wake, add some swirling motion
                const wakeStrength = (dotProduct - 0.7) / 0.3 * clampedInfluence;
                
                // Create more complex wake effects for a jet
                // Includes wingtip vortices and engine exhaust effects
                let wakeEffect;
                
                // Wing tip vortices (stronger at certain z positions)
                const wingTipEffect = Math.exp(-Math.pow((Math.abs(z) - 2.0), 2)); 
                
                // Engine exhaust (stronger turbulence directly behind engines)
                const leftEngineEffect = Math.exp(-Math.pow(z + 1.2, 2) * 3);
                const rightEngineEffect = Math.exp(-Math.pow(z - 1.2, 2) * 3);
                const engineEffect = Math.max(leftEngineEffect, rightEngineEffect);
                
                // Combine effects
                wakeEffect = new THREE.Vector3(
                    -0.1 * flowParams.baseSpeed * wakeStrength,
                    Math.sin(time * 1.5 + x * 0.5 + z * 0.2) * wakeStrength * 0.3 * flowParams.baseSpeed * (1 + engineEffect * 2),
                    Math.cos(time * 1.5 + x * 0.5) * wakeStrength * 0.3 * flowParams.baseSpeed * (1 + wingTipEffect)
                );
                
                // Add rotational component for wingtip vortices
                if (Math.abs(z) > 1.5 && Math.abs(z) < 2.5) {
                    const vortexStrength = 0.2 * wakeStrength * wingTipEffect;
                    if (z > 0) {
                        // Right wingtip vortex (clockwise)
                        wakeEffect.y += vortexStrength * (pos.y - jetModel.position.y);
                    } else {
                        // Left wingtip vortex (counter-clockwise)
                        wakeEffect.y -= vortexStrength * (pos.y - jetModel.position.y);
                    }
                }
                
                tangentialComponent.add(wakeEffect);
            }
            
            // Blend between the unaffected flow and the diverted flow based on influence
            velocity.copy(tangentialComponent).multiplyScalar(clampedInfluence)
                .add(baseFlow.clone().multiplyScalar(1 - clampedInfluence));
        }
    }
    
    return velocity;
}

// Calculate pressure at a point based on velocity and position
function getPressureAtPoint(x, y, z, velocity, time) {
    const pos = new THREE.Vector3(x, y, z);
    const distanceToJet = pos.distanceTo(jetModel.position);
    
    // Bernoulli's principle: pressure is inversely related to velocity squared
    const speedSquared = velocity.lengthSq();
    
    // Higher pressure at stagnation points (where flow hits the jet)
    let pressure = flowParams.pressureScale * (1 - speedSquared / (flowParams.baseSpeed * flowParams.baseSpeed));
    
    // Increase pressure at the front of the jet (stagnation point)
    if (distanceToJet < flowParams.objectInfluence) {
        // Compute direction from jet center to this point
        const vectorToPoint = pos.clone().sub(jetModel.position).normalize();
        const dotProduct = vectorToPoint.dot(flowParams.flowDirection.clone().normalize());
        
        // If the point is upstream of the jet (dot product is negative), increase pressure
        if (dotProduct < 0) {
            pressure += (1 - distanceToJet / flowParams.objectInfluence) * (-dotProduct) * 0.8;
        }
        
        // Lower pressure at the top of the wings/fuselage (lift generation)
        if (Math.abs(pos.z) < 2 && // Within the wingspan
            pos.y > 0 && pos.y < 1 && // Above the jet
            Math.abs(pos.x) < 2) { // Around the wing area
            pressure -= (1 - distanceToJet / flowParams.objectInfluence) * 0.5;
        }
    }
    
    return pressure;
}

// Color mapping function based on pressure/velocity
function getPressureColor(pressure) {
    // Map pressure to a color (blue for low pressure/high velocity, red for high pressure/low velocity)
    const t = Math.max(0, Math.min(1, (pressure - flowParams.colorMin) / (flowParams.colorMax - flowParams.colorMin)));
    const color = new THREE.Color();
    
    // Blue (0.66) to Red (0)
    color.setHSL(0.66 * (1 - t), 1, 0.5); 
    return color;
}

// Initialize streamlines with a pattern for better jet coverage
function initializeStreamlines() {
    // Clear existing streamlines
    streamlines.forEach(s => streamlinesGroup.remove(s.line));
    streamlines.length = 0;
    
    // Create more comprehensive coverage with multiple starting planes
    const startX = -8; // Start further before the jet
    
    // 1. Create a grid of starting points
    const gridSize = 6; // Grid size
    const gridDensity = 0.8; // Spacing between streamlines
    
    for (let y = -gridSize/2; y <= gridSize/2; y += gridDensity) {
        for (let z = -gridSize/2; z <= gridSize/2; z += gridDensity) {
            createStreamline(startX, y, z);
        }
    }
    
    // 2. Add extra streamlines to target specific areas
    
    // More streamlines around the wings
    for (let x = -2; x <= 2; x += 0.8) {
        for (let z = -2.5; z <= 2.5; z += 0.5) {
            createStreamline(startX, 0, z); // At wing level
            createStreamline(startX, 0.5, z); // Above wings
            createStreamline(startX, -0.5, z); // Below wings
        }
    }
    
    // Extra streamlines for engine intakes and exhausts
    createStreamline(startX, -0.6, -1.2); // Left engine
    createStreamline(startX, -0.6, 1.2);  // Right engine
    createStreamline(startX, -0.7, -1.2);
    createStreamline(startX, -0.7, 1.2);
    createStreamline(startX, -0.5, -1.2);
    createStreamline(startX, -0.5, 1.2);
    
    // Streamlines for wingtip vortices
    for (let y = -1; y <= 1; y += 0.4) {
        createStreamline(startX, y, -2); // Left wingtip
        createStreamline(startX, y, 2);  // Right wingtip
    }
    
    // Extra streamlines along the fuselage centerline
    for (let y = -0.5; y <= 0.5; y += 0.25) {
        createStreamline(startX, y, 0);
    }
}

// Create a single streamline
function createStreamline(startX, startY, startZ) {
    const points = [];
    let pos = new THREE.Vector3(startX, startY, startZ);
    
    // Generate points along the streamline with smaller time steps for more precision
    const smallerDt = dt * 0.5; // Smaller time step for more accurate integration
    const moreSteps = steps * 1.5; // More steps for longer streamlines
    
    // Track if this streamline interacts with the jet
    let touchesJet = false;
    let minDistToJet = Infinity;
    
    for (let j = 0; j < moreSteps; j++) {
        points.push(pos.clone());
        
        // Get velocity at this point using RK4 integration for more accuracy
        const vel = integrateRK4(pos, time, smallerDt);
        
        // Track minimum distance to jet
        const distToJet = pos.distanceTo(jetModel.position);
        minDistToJet = Math.min(minDistToJet, distToJet);
        
        // Mark if close to jet surface
        if (distToJet <= jetBoundingSphere.radius + flowParams.surfaceOffset) {
            touchesJet = true;
        }
        
        // Skip if velocity is very small (inside object or stagnation point)
        if (vel.length() < 0.001) break;
        
        // Move in the direction of the velocity
        pos.add(vel);
        
        // Terminate if we're too far downstream (improve performance)
        if (pos.x > startX + 20) break;
    }
    
    // Discard very short streamlines
    if (points.length < 5) {
        return;
    }
    
    // Create geometry from points
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    
    // Calculate pressure/velocity at each point
    const pressures = points.map(p => {
        const vel = getVelocityAtPoint(p.x, p.y, p.z, time);
        return getPressureAtPoint(p.x, p.y, p.z, vel, time);
    });
    
    // Convert pressures to colors
    const colors = [];
    pressures.forEach(p => {
        const color = getPressureColor(p);
        colors.push(color.r, color.g, color.b);
    });
    
    // Set colors as vertex attribute
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    
    // Create line material with vertex colors
    const material = new THREE.LineBasicMaterial({ 
        vertexColors: true, 
        linewidth: touchesJet ? 2 : 1, // Make lines that touch the jet thicker
        transparent: true,
        opacity: touchesJet ? 0.9 : 0.6 // Make lines that touch the jet more visible
    });
    
    // Create the line
    const streamline = new THREE.Line(geometry, material);
    
    // Add to the group
    streamlinesGroup.add(streamline);
    
    // Save for animation
    streamlines.push({ 
        line: streamline, 
        points: points, 
        pressures: pressures, 
        startPos: new THREE.Vector3(startX, startY, startZ),
        touchesJet: touchesJet
    });
}

// RK4 integration for more accurate streamline calculation
function integrateRK4(position, time, dt) {
    // Get velocity at initial position (k1)
    const k1 = getVelocityAtPoint(position.x, position.y, position.z, time);
    
    // Get velocity at position + k1*dt/2 (k2)
    const pos2 = position.clone().add(k1.clone().multiplyScalar(dt/2));
    const k2 = getVelocityAtPoint(pos2.x, pos2.y, pos2.z, time + dt/2);
    
    // Get velocity at position + k2*dt/2 (k3)
    const pos3 = position.clone().add(k2.clone().multiplyScalar(dt/2));
    const k3 = getVelocityAtPoint(pos3.x, pos3.y, pos3.z, time + dt/2);
    
    // Get velocity at position + k3*dt (k4)
    const pos4 = position.clone().add(k3.clone().multiplyScalar(dt));
    const k4 = getVelocityAtPoint(pos4.x, pos4.y, pos4.z, time + dt);
    
    // Combine the four velocities with weights
    const velocity = new THREE.Vector3()
        .add(k1)
        .add(k2.multiplyScalar(2))
        .add(k3.multiplyScalar(2))
        .add(k4)
        .multiplyScalar(dt / 6);
    
    return velocity;
}

// Initialize the streamlines
initializeStreamlines();

// Create pressure visualization on jet surface
const pressureVisualization = new THREE.Group();
scene.add(pressureVisualization);

// Create a copy of each part with color mapping for pressure visualization
function createPressureVisualization() {
    // Clear existing pressure visualization
    while(pressureVisualization.children.length > 0) {
        pressureVisualization.remove(pressureVisualization.children[0]);
    }
    
    // Process each part of the jet
    jetModel.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            // Create a copy of the geometry
            const geometry = child.geometry.clone();
            
            // Create color attribute
            const colors = new Float32Array(geometry.attributes.position.count * 3);
            for (let i = 0; i < geometry.attributes.position.count; i++) {
                colors[i*3] = 0.5;     // R
                colors[i*3+1] = 0.5;   // G
                colors[i*3+2] = 1.0;   // B (default blue)
            }
            
            geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
            
            // Create mesh with vertex colors
            const material = new THREE.MeshPhongMaterial({
                vertexColors: true,
                transparent: true,
                opacity: 0.8,
                shininess: 80
            });
            
            const pressureMesh = new THREE.Mesh(geometry, material);
            
            // Match position and rotation
            pressureMesh.position.copy(child.position);
            pressureMesh.rotation.copy(child.rotation);
            pressureMesh.scale.copy(child.scale);
            
            // Add to pressure visualization group
            pressureVisualization.add(pressureMesh);
        }
    });
    
    // Match overall position and rotation
    pressureVisualization.position.copy(jetModel.position);
    pressureVisualization.rotation.copy(jetModel.rotation);
}

// Create initial pressure visualization
createPressureVisualization();

// Update pressure visualization on the jet surface
function updatePressureVisualization() {
    // Only update occasionally for performance
    if (frameCount % 10 !== 0) return;
    
    // Update rotation to match jet
    pressureVisualization.rotation.z = flowParams.jetAngle;
    
    // Update each pressure mesh
    pressureVisualization.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            const positions = child.geometry.attributes.position;
            const colors = child.geometry.attributes.color;
            
            for (let i = 0; i < positions.count; i++) {
                // Get vertex position in world space
                const vertex = new THREE.Vector3(
                    positions.array[i*3],
                    positions.array[i*3+1],
                    positions.array[i*3+2]
                );
                
                // Convert to world space
                vertex.applyMatrix4(child.matrixWorld);
                
                // Get normal (approximated as direction from center to vertex)
                const normal = vertex.clone().sub(jetModel.position).normalize();
                
                // Calculate pressure based on position relative to flow
                const flowDir = flowParams.flowDirection.clone().normalize();
                const dotProduct = normal.dot(flowDir);
                
                // Higher pressure at the front (negative dot product), lower at sides, medium at back
                let pressure;
                
                // Stagnation points (front)
                if (dotProduct < -0.7) {
                    pressure = flowParams.colorMax * 0.95;
                } 
                // High velocity areas (top of wings, sides of fuselage)
                else if (Math.abs(dotProduct) < 0.4 && vertex.y > 0 && Math.abs(vertex.x) < 2) {
                    pressure = flowParams.colorMin * 0.9;
                }
                // Wake region
                else if (dotProduct > 0.7) {
                    pressure = (flowParams.colorMin + flowParams.colorMax) * 0.4;
                }
                // Transition areas
                else {
                    pressure = flowParams.colorMin + (0.5 - Math.abs(dotProduct)) * 
                              (flowParams.colorMax - flowParams.colorMin);
                }
                
                // Apply color based on pressure
const color = getPressureColor(pressure);
                
// Set color in the buffer
colors.array[i*3] = color.r;
colors.array[i*3+1] = color.g;
colors.array[i*3+2] = color.b;
            }
            
            // Flag attribute for update
            colors.needsUpdate = true;
        }
    });
}

// Animation loop
function animate() {
    requestAnimationFrame(animate);
    
    // Update time and frame counter
    time += 0.01;
    frameCount++;
    
    // Update controls
    controls.update();
    
    // Update pressure visualization
    updatePressureVisualization();
    
    // Animate streamlines every few frames for performance
    if (frameCount % 5 === 0) {
        animateStreamlines();
    }
    
    // Render the scene
    renderer.render(scene, camera);
}

// Animate streamlines with flow patterns
function animateStreamlines() {
    // Only animate a subset of streamlines each frame for performance
    const animateCount = Math.ceil(streamlines.length / 5);
    const startIdx = (frameCount / 5) % 5 * animateCount;
    
    for (let i = startIdx; i < Math.min(startIdx + animateCount, streamlines.length); i++) {
        const streamline = streamlines[i];
        const geometry = streamline.line.geometry;
        const positions = geometry.attributes.position;
        
        // Recalculate streamline points
        let pos = streamline.startPos.clone();
        
        for (let j = 0; j < positions.count; j++) {
            positions.array[j*3] = pos.x;
            positions.array[j*3+1] = pos.y;
            positions.array[j*3+2] = pos.z;
            
            // Get velocity at this point
            const vel = integrateRK4(pos, time, dt);
            
            // Calculate pressure at this point for color
            const pressure = getPressureAtPoint(pos.x, pos.y, pos.z, vel, time);
            const color = getPressureColor(pressure);
            
            // Update color
            const colors = geometry.attributes.color;
            colors.array[j*3] = color.r;
            colors.array[j*3+1] = color.g;
            colors.array[j*3+2] = color.b;
            
            // Skip if velocity is very small (inside object or stagnation point)
            if (vel.length() < 0.001) break;
            
            // Move in the direction of the velocity
            pos.add(vel);
            
            // Terminate if we're too far downstream
            if (pos.x > streamline.startPos.x + 20) break;
        }
        
        // Flag geometries for update
        positions.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
    }
}

// Handle window resize
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onWindowResize, false);

// Add GUI for adjusting parameters
function addGUI() {
    const gui = new dat.GUI();
    
    // Flow parameters
    const flowFolder = gui.addFolder('Flow Parameters');
    flowFolder.add(flowParams, 'baseSpeed', 0.1, 2.0).name('Flow Speed').onChange(initializeStreamlines);
    flowFolder.add(flowParams, 'objectInfluence', 2, 10).name('Influence Radius').onChange(initializeStreamlines);
    flowFolder.add(flowParams, 'surfaceFlow', 0.0, 2.0).name('Surface Flow').onChange(initializeStreamlines);
    flowFolder.add(flowParams, 'flowVariation', 0, 0.5).name('Turbulence').onChange(initializeStreamlines);
    flowFolder.add(flowParams, 'timeScale', 0.05, 1.0).name('Time Scale');
    flowFolder.add(flowParams, 'jetAngle', -0.5, 0.5).name('Angle of Attack').onChange(function(value) {
        jetModel.rotation.z = value;
        initializeStreamlines();
    });
    flowFolder.open();
    
    // Visualization parameters
    const visFolder = gui.addFolder('Visualization');
    visFolder.add(flowParams, 'pressureScale', 0.1, 2.0).name('Pressure Scale');
    visFolder.add(flowParams, 'colorMin', 0, 0.5).name('Color Min');
    visFolder.add(flowParams, 'colorMax', 0.5, 1.0).name('Color Max');
    
    // Actions
    const actionFolder = gui.addFolder('Actions');
    actionFolder.add({ resetView: function() {
        camera.position.set(10, 5, 10);
        camera.lookAt(0, 0, 0);
        controls.update();
    }}, 'resetView').name('Reset Camera');
    
    actionFolder.add({ resetStreamlines: initializeStreamlines }, 'resetStreamlines').name('Reset Streamlines');
    
    actionFolder.add({ togglePressure: function() {
        pressureVisualization.visible = !pressureVisualization.visible;
    }}, 'togglePressure').name('Toggle Pressure Map');
    
    actionFolder.add({ toggleWireframe: function() {
        jetModel.traverse((child) => {
            if (child instanceof THREE.Mesh && child.children.length > 0) {
                child.children[0].visible = !child.children[0].visible;
            }
        });
    }}, 'toggleWireframe').name('Toggle Wireframe');
    
    actionFolder.open();
    
    return gui;
}

// Initialize GUI if dat.GUI is available
let gui;
if (window.dat) {
    gui = addGUI();
} else {
    console.warn('dat.GUI not loaded. GUI controls unavailable.');
}

// Add info panel
function addInfoPanel() {
    const panel = document.createElement('div');
    panel.style.position = 'absolute';
    panel.style.top = '10px';
    panel.style.left = '10px';
    panel.style.backgroundColor = 'rgba(0,0,0,0.7)';
    panel.style.color = 'white';
    panel.style.padding = '10px';
    panel.style.borderRadius = '5px';
    panel.style.fontFamily = 'Arial, sans-serif';
    panel.style.fontSize = '14px';
    panel.style.pointerEvents = 'none';
    panel.style.zIndex = '1000';
    panel.innerHTML = `
        <h3 style="margin-top: 0;">Jet Aircraft CFD Simulation</h3>
        <p>
            <strong>Blue:</strong> Low Pressure / High Velocity<br>
            <strong>Red:</strong> High Pressure / Low Velocity<br>
            <strong>Controls:</strong> Click and drag to rotate, scroll to zoom
        </p>
    `;
    document.body.appendChild(panel);
    return panel;
}

const infoPanel = addInfoPanel();

// Start animation
animate();

// Add keyboard controls
document.addEventListener('keydown', function(event) {
    // Arrow keys adjust angle of attack
    if (event.key === 'ArrowUp') {
        flowParams.jetAngle += 0.05;
        if (flowParams.jetAngle > 0.5) flowParams.jetAngle = 0.5;
        jetModel.rotation.z = flowParams.jetAngle;
        initializeStreamlines();
    } else if (event.key === 'ArrowDown') {
        flowParams.jetAngle -= 0.05;
        if (flowParams.jetAngle < -0.5) flowParams.jetAngle = -0.5;
        jetModel.rotation.z = flowParams.jetAngle;
        initializeStreamlines();
    }
    
    // R key resets streamlines
    if (event.key === 'r' || event.key === 'R') {
        initializeStreamlines();
    }
    
    // P key toggles pressure visualization
    if (event.key === 'p' || event.key === 'P') {
        pressureVisualization.visible = !pressureVisualization.visible;
    }
    
    // W key toggles wireframe
    if (event.key === 'w' || event.key === 'W') {
        jetModel.traverse((child) => {
            if (child instanceof THREE.Mesh && child.children.length > 0) {
                child.children[0].visible = !child.children[0].visible;
            }
        });
    }
});

// Export features for potential external use
const CFDSimulation = {
    flowParams: flowParams,
    jetModel: jetModel,
    streamlines: streamlines,
    initializeStreamlines: initializeStreamlines,
    getVelocityAtPoint: getVelocityAtPoint,
    getPressureAtPoint: getPressureAtPoint
};

// Optional: expose to window for debugging
window.CFDSimulation = CFDSimulation;