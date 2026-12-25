import bpy


SOLID_MATERIAL_TOKENS = (
    "local_asphalt",
    "local_three_lane",
    "local_two_lane",
    "local_pavement",
    "railing",
    "concrete",
    "bridgesupport",
)

VISUAL_MATERIAL_TOKENS = (
    "local_lane",
    "arrow_left",
    "arrow_right",
    "crossing",
)

SOLID_COLLECTION_NAME = "Collision_Solid"
VISUAL_COLLECTION_NAME = "Visual_Only"


def get_or_create_collection(scene, name):
    collection = bpy.data.collections.get(name)
    if collection is None:
        collection = bpy.data.collections.new(name)

    if scene.collection.children.get(name) is None:
        scene.collection.children.link(collection)

    return collection


def classify_object(obj):
    labels = [obj.name]
    labels.extend(
        material.name
        for material in obj.data.materials
        if material is not None
    )
    labels = [label.lower() for label in labels]

    is_explicit_visual = any(
        label.startswith("vis_") or "_vis_" in label
        for label in labels
    )
    is_explicit_solid = any(
        label.startswith("col_") or "_col_" in label
        for label in labels
    )
    if is_explicit_visual:
        return "visual"
    if is_explicit_solid:
        return "solid"

    is_visual = any(
        token in label
        for label in labels
        for token in VISUAL_MATERIAL_TOKENS
    )
    is_solid = any(
        token in label
        for label in labels
        for token in SOLID_MATERIAL_TOKENS
    )

    if is_visual:
        return "visual"
    if is_solid:
        return "solid"
    return "unknown"


def move_to_collection(obj, target_collection):
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)

    target_collection.objects.link(obj)


def main():
    scene = bpy.context.scene
    solid_collection = get_or_create_collection(scene, SOLID_COLLECTION_NAME)
    visual_collection = get_or_create_collection(scene, VISUAL_COLLECTION_NAME)

    counts = {"solid": 0, "visual": 0, "unknown": 0}
    unknown_names = []

    for obj in list(scene.objects):
        if obj.type != "MESH":
            continue

        classification = classify_object(obj)
        if classification == "solid":
            move_to_collection(obj, solid_collection)
            counts["solid"] += 1
        else:
            move_to_collection(obj, visual_collection)
            counts["visual"] += 1
            if classification == "unknown":
                counts["unknown"] += 1
                unknown_names.append(obj.name)

    print(
        "GLB sorting complete: "
        f"{counts['solid']} collision meshes, "
        f"{counts['visual']} visual-only meshes."
    )
    if unknown_names:
        print(
            "Unrecognized meshes were placed in Visual_Only; "
            "review their materials before using the collision collection:"
        )
        for name in unknown_names:
            print(f"  - {name}")


main()
