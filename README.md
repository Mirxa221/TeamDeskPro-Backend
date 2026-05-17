
```
backend
├─ package-lock.json
├─ package.json
├─ prisma
│  └─ schema.prisma
└─ src
   ├─ controllers
   │  ├─ authController.js
   │  ├─ manager
   │  │  ├─ departmentController.js
   │  │  ├─ invitationController.js
   │  │  └─ taskController.js
   │  └─ Organizationcontroller.js
   ├─ index.js
   ├─ lib
   │  └─ prisma.js
   ├─ middleware
   │  ├─ authMiddleware.js
   │  └─ rateLimiter.js
   ├─ routes
   │  ├─ authRoutes.js
   │  ├─ manager
   │  │  ├─ departmentRoutes.js
   │  │  ├─ invitationRoutes.js
   │  │  └─ taskRoutes.js
   │  └─ organizationRoutes.js
   └─ utils
      ├─ emailQueue.js
      ├─ emailService.js
      └─ generateToken.js

```