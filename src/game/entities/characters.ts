import * as THREE from "three";

export function createCharacter(shirtColor: string, coatColor: string) {
  const character = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: coatColor,
    roughness: 0.9,
  });
  const skinMaterial = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.95,
  });

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.34, 0.55, 4, 8),
    bodyMaterial,
  );
  body.position.y = 0.77;
  body.castShadow = true;
  character.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.23, 12, 10),
    skinMaterial,
  );
  head.position.y = 1.38;
  head.castShadow = true;
  character.add(head);

  return character;
}

export function createContact(scene: THREE.Scene, position: THREE.Vector3) {
  const contact = createCharacter("#c0c2ca", "#545d56");
  contact.position.copy(position);
  scene.add(contact);

  const marker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3, 0),
    new THREE.MeshBasicMaterial({
      color: "#ffc45e",
      toneMapped: false,
    }),
  );
  marker.name = "Contact_Objective_Marker";
  marker.position.set(0, 2.45, 0);
  contact.add(marker);

  const markerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.045, 6, 28),
    new THREE.MeshBasicMaterial({
      color: "#ffc45e",
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    }),
  );
  markerRing.name = "Contact_Objective_Ring";
  markerRing.rotation.x = -Math.PI / 2;
  markerRing.position.y = 0.035;
  contact.add(markerRing);

  return contact;
}
