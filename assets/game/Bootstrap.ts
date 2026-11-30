import {
    Camera, Canvas, Color, director, Director, Layers, Node,
    ResolutionPolicy, UITransform, view,
} from 'cc';
import { EDITOR } from 'cc/env';
import { AppRoot } from './AppRoot';
import { CREAM, DESIGN_H, DESIGN_W } from './ui';

/**
 * The scene has no Canvas; build the whole 2D UI at runtime, once per scene
 * launch. Everything is drawn with Graphics and Labels — no image assets.
 */
if (!EDITOR) {
    director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
        const scene = director.getScene();
        if (!scene) return;
        // Tall phones (taller than 16:9): FIXED_WIDTH keeps the 1080-wide
        // content scale and exposes extra design height above/below, which
        // the backdrop + popup dimmers extend into (notch/home-indicator
        // safe). Squarer screens: SHOW_ALL letterboxes with cream bars.
        const applyPolicy = () => {
            const fs = view.getFrameSize();
            const tall = fs.height / Math.max(1, fs.width) > DESIGN_H / DESIGN_W;
            view.setDesignResolutionSize(
                DESIGN_W, DESIGN_H,
                tall ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.SHOW_ALL,
            );
        };
        applyPolicy();
        view.setResizeCallback(applyPolicy);

        const canvasNode = new Node('GameCanvas');
        canvasNode.layer = Layers.Enum.UI_2D;
        scene.addChild(canvasNode);
        canvasNode.setPosition(DESIGN_W / 2, DESIGN_H / 2, 0);
        const ut = canvasNode.addComponent(UITransform);
        ut.setContentSize(DESIGN_W, DESIGN_H);
        const canvas = canvasNode.addComponent(Canvas);

        const camNode = new Node('UICamera');
        camNode.layer = Layers.Enum.UI_2D;
        canvasNode.addChild(camNode);
        camNode.setPosition(0, 0, 1000);
        const cam = camNode.addComponent(Camera);
        cam.projection = Camera.ProjectionType.ORTHO;
        cam.orthoHeight = DESIGN_H / 2;
        cam.visibility = Layers.Enum.UI_2D;
        cam.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        cam.clearColor = new Color(CREAM.r, CREAM.g, CREAM.b, 255);
        cam.priority = 1000; // above the scene's 3D camera

        canvas.cameraComponent = cam;
        canvas.alignCanvasWithScreen = true;

        canvasNode.addComponent(AppRoot);
    });
}
